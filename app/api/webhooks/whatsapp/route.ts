import { createHmac, timingSafeEqual } from "node:crypto";
import { after, type NextRequest, NextResponse } from "next/server";
import { getWhatsappConfig, type WhatsappConfig } from "@/lib/whatsapp/config";
import { getMediaUrl, downloadMedia } from "@/lib/whatsapp/media";
import { sendWhatsappText } from "@/lib/whatsapp/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgentTurn } from "@/lib/agent/run-turn";
import type { AgentImageData } from "@/lib/agent";
import { log } from "@/lib/logger";
import { extractErrorMessage } from "@/lib/utils/errors";
import { upsertContact } from "@/lib/repositories/contacts.repository";
import { upsertInboundMessage } from "@/lib/repositories/messages.repository";
import {
  resolveConversation,
  getConversationBotActive,
} from "@/lib/repositories/conversations.repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONVERSATION_SESSION_HOURS = 8;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const RATE_LIMIT_MAX_ENTRIES = 10_000;

// Rate limit en memoria por IP. Por instancia (no global en despliegues
// multi-instancia) — aceptable para el volumen del MVP.
const requestLog = new Map<string, number[]>();

function getClientIp(request: NextRequest): string {
  // x-real-ip es más confiable que x-forwarded-for (que el cliente puede
  // encadenar/falsificar); se usa como fuente primaria y el segundo solo
  // como fallback.
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (requestLog.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLog.set(ip, timestamps);
    return true;
  }

  timestamps.push(now);
  requestLog.set(ip, timestamps);

  // Evita crecimiento no acotado del Map: descarta la entrada más antigua
  // (primera en orden de inserción) al superar el máximo.
  if (requestLog.size > RATE_LIMIT_MAX_ENTRIES) {
    const oldestKey = requestLog.keys().next().value;
    if (oldestKey !== undefined) {
      requestLog.delete(oldestKey);
    }
  }

  return false;
}

export async function GET(request: NextRequest) {
  const config = await getWhatsappConfig(createAdminClient());
  if (!config) {
    return new NextResponse("Not configured", { status: 403 });
  }

  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === config.verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const start = Date.now();
  const ip = getClientIp(request);

  if (isRateLimited(ip)) {
    log("webhook_rate_limited", { latency_ms: Date.now() - start });
    return new NextResponse("Too Many Requests", { status: 429 });
  }

  const config = await getWhatsappConfig(createAdminClient());
  if (!config) {
    log("webhook_not_configured", { latency_ms: Date.now() - start });
    return new NextResponse("Not configured", { status: 403 });
  }

  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-hub-signature-256");

  if (!isValidSignature(rawBody, signatureHeader, config.appSecret)) {
    log("webhook_invalid_signature", { latency_ms: Date.now() - start });
    return new NextResponse("Unauthorized", { status: 401 });
  }

  // Responder 200 de inmediato; el procesamiento sigue en background.
  after(async () => {
    await processIncomingPayload(rawBody, config);
  });

  log("webhook_accepted", { latency_ms: Date.now() - start });
  return new NextResponse("OK", { status: 200 });
}

function isValidSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) {
    return false;
  }

  const expectedHex = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "hex");

  if (expected.length !== received.length) {
    return false;
  }

  return timingSafeEqual(expected, received);
}

type WhatsappMessage = {
  from: string;
  id: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
};

function extractMessages(rawBody: string): WhatsappMessage[] {
  try {
    const payload = JSON.parse(rawBody);
    const entries = payload?.entry ?? [];
    const messages: WhatsappMessage[] = [];

    for (const entry of entries) {
      for (const change of entry?.changes ?? []) {
        for (const message of change?.value?.messages ?? []) {
          if (message?.id && message?.from) {
            messages.push(message);
          }
        }
      }
    }

    return messages;
  } catch {
    return [];
  }
}

async function processIncomingPayload(rawBody: string, config: WhatsappConfig) {
  const messages = extractMessages(rawBody);
  if (messages.length === 0) return;

  const supabase = createAdminClient();

  for (const message of messages) {
    const messageStart = Date.now();

    try {
      const { data: contact, error: contactError } = await upsertContact(
        supabase,
        message.from
      );

      if (contactError || !contact) {
        throw contactError ?? new Error("contact upsert returned no row");
      }

      const conversationId = await resolveConversationId(supabase, contact.id);

      const isImage = message.type === "image";
      const content = isImage
        ? message.image?.caption
          ? `[imagen] ${message.image.caption}`
          : "[imagen]"
        : (message.text?.body ?? null);

      if (message.type !== "text" && message.type !== "image") {
        log("webhook_unsupported_type", { type: message.type, wa_message_id: message.id });
      }

      // Con ignoreDuplicates, un reenvío de Meta del mismo wa_message_id
      // devuelve [] (sin fila) — no se invoca al agente para evitar
      // respuestas duplicadas.
      const { data: insertedMessages, error: messageError } = await upsertInboundMessage(
        supabase,
        {
          conversationId,
          waMessageId: message.id,
          content,
          raw: message,
        }
      );

      if (messageError) {
        throw messageError;
      }

      log("webhook_message_stored", {
        wa_message_id: message.id,
        latency_ms: Date.now() - messageStart,
      });

      const isNewMessage = (insertedMessages?.length ?? 0) > 0;

      if (isNewMessage) {
        let imageData: AgentImageData | undefined;
        let incomingMessage = message.text?.body ?? "";

        if (isImage && message.image?.id) {
          try {
            const { url, mimeType } = await getMediaUrl(message.image.id, config.accessToken);
            const base64 = await downloadMedia(url, config.accessToken);
            imageData = { base64, mimeType: message.image.mime_type ?? mimeType };
            incomingMessage = message.image.caption ?? "";
            log("webhook_image_downloaded", {
              wa_message_id: message.id,
              latency_ms: Date.now() - messageStart,
            });
          } catch (err) {
            log("webhook_image_download_error", {
              wa_message_id: message.id,
              error: extractErrorMessage(err),
            });

            if (message.image.caption) {
              incomingMessage = message.image.caption;
            } else {
              await sendWhatsappText({
                phoneNumberId: config.phoneNumberId,
                accessToken: config.accessToken,
                to: message.from,
                body: "No pude procesar la imagen. ¿Puedes describirla o reenviarla?",
              });
            }
          }
        }

        if (incomingMessage || imageData) {
          await maybeReplyWithAgent({
            supabase,
            conversationId,
            contact,
            to: message.from,
            incomingMessage,
            imageData,
            messageStart,
          });
        }
      }
    } catch (err) {
      log("webhook_message_error", {
        wa_message_id: message.id,
        latency_ms: Date.now() - messageStart,
        error: extractErrorMessage(err),
      });
    }
  }
}

async function maybeReplyWithAgent({
  supabase,
  conversationId,
  contact,
  to,
  incomingMessage,
  imageData,
  messageStart,
}: {
  supabase: ReturnType<typeof createAdminClient>;
  conversationId: string;
  contact: { id: string; purchase_history: unknown };
  to: string;
  incomingMessage: string;
  imageData?: AgentImageData;
  messageStart: number;
}) {
  const { data: conversation, error: conversationError } = await getConversationBotActive(
    supabase,
    conversationId
  );

  if (conversationError) {
    throw conversationError;
  }

  if (!conversation?.bot_active) {
    return;
  }

  await runAgentTurn({
    supabase,
    conversationId,
    to,
    contact,
    incomingMessage,
    imageData,
    messageStart,
  });
}

async function resolveConversationId(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string
): Promise<string> {
  // Resuelve la sesión de forma atómica en la BD (UPDATE + INSERT ...
  // ON CONFLICT sobre un índice único parcial) para evitar la carrera de
  // select→insert entre entregas concurrentes del webhook.
  const { data, error } = await resolveConversation(
    supabase,
    contactId,
    CONVERSATION_SESSION_HOURS
  );

  if (error || !data) {
    throw error ?? new Error("resolve_conversation returned no id");
  }

  return data;
}
