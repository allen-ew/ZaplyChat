import { createHmac, timingSafeEqual } from "node:crypto";
import { after, type NextRequest, NextResponse } from "next/server";
import { getWhatsappConfig } from "@/lib/whatsapp/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAgentTurn } from "@/lib/agent/run-turn";
import { log } from "@/lib/logger";
import { extractErrorMessage } from "@/lib/utils/errors";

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
    await processIncomingPayload(rawBody);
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

type WhatsappTextMessage = {
  from: string;
  id: string;
  text?: { body?: string };
};

function extractMessages(rawBody: string): WhatsappTextMessage[] {
  try {
    const payload = JSON.parse(rawBody);
    const entries = payload?.entry ?? [];
    const messages: WhatsappTextMessage[] = [];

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

async function processIncomingPayload(rawBody: string) {
  const messages = extractMessages(rawBody);
  if (messages.length === 0) return;

  const supabase = createAdminClient();

  for (const message of messages) {
    const messageStart = Date.now();

    try {
      const { data: contact, error: contactError } = await supabase
        .from("contacts")
        .upsert(
          {
            wa_phone: message.from,
            last_interaction_at: new Date().toISOString(),
          },
          { onConflict: "wa_phone" }
        )
        .select("id, purchase_history")
        .single();

      if (contactError || !contact) {
        throw contactError ?? new Error("contact upsert returned no row");
      }

      const conversationId = await resolveConversationId(supabase, contact.id);

      // Con ignoreDuplicates, un reenvío de Meta del mismo wa_message_id
      // devuelve [] (sin fila) — no se invoca al agente para evitar
      // respuestas duplicadas.
      const { data: insertedMessages, error: messageError } = await supabase
        .from("messages")
        .upsert(
          {
            conversation_id: conversationId,
            wa_message_id: message.id,
            direction: "inbound",
            sender: "contact",
            content: message.text?.body ?? null,
            raw: message,
          },
          { onConflict: "wa_message_id", ignoreDuplicates: true }
        )
        .select("id");

      if (messageError) {
        throw messageError;
      }

      log("webhook_message_stored", {
        wa_message_id: message.id,
        latency_ms: Date.now() - messageStart,
      });

      const isNewMessage = (insertedMessages?.length ?? 0) > 0;
      const messageText = message.text?.body;

      if (isNewMessage && messageText) {
        await maybeReplyWithAgent({
          supabase,
          conversationId,
          contact,
          to: message.from,
          messageStart,
        });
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
  messageStart,
}: {
  supabase: ReturnType<typeof createAdminClient>;
  conversationId: string;
  contact: { purchase_history: unknown };
  to: string;
  messageStart: number;
}) {
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("bot_active")
    .eq("id", conversationId)
    .single();

  if (conversationError) {
    throw conversationError;
  }

  if (!conversation?.bot_active) {
    return;
  }

  await runAgentTurn({ supabase, conversationId, to, contact, messageStart });
}

async function resolveConversationId(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string
): Promise<string> {
  // Resuelve la sesión de forma atómica en la BD (UPDATE + INSERT ...
  // ON CONFLICT sobre un índice único parcial) para evitar la carrera de
  // select→insert entre entregas concurrentes del webhook.
  const { data, error } = await supabase.rpc("resolve_conversation", {
    p_contact_id: contactId,
    p_session_hours: CONVERSATION_SESSION_HOURS,
  });

  if (error || !data) {
    throw error ?? new Error("resolve_conversation returned no id");
  }

  return data;
}
