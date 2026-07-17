import type { SupabaseClient } from "@supabase/supabase-js";
import {
  runAgent,
  type AgentContact,
  type AgentHistoryMessage,
  type ResumeContext,
} from "@/lib/agent";
import { getWhatsappConfig } from "@/lib/whatsapp/config";
import { sendWhatsappText } from "@/lib/whatsapp/send";
import { log } from "@/lib/logger";
import { getPendingClarification } from "@/lib/repositories/clarifications.repository";
import { getAgentConfig } from "@/lib/repositories/agent-config.repository";
import {
  getConversationHistory,
  insertOutboundMessage,
} from "@/lib/repositories/messages.repository";

const AGENT_HISTORY_LIMIT = 20;

/**
 * Turno de agente compartido entre el webhook (inbound, admin client) y el
 * resume desde el dashboard (Server Action, cliente de sesión del staff —
 * ver app/(app)/conversaciones/actions.ts). Agnóstico del cliente Supabase
 * para no depender de service_role fuera del webhook.
 */
export async function runAgentTurn({
  supabase,
  conversationId,
  to,
  contact,
  incomingMessage,
  resumeContext,
  messageStart,
  resolvingClarificationId,
}: {
  supabase: SupabaseClient;
  conversationId: string;
  to: string;
  contact: AgentContact;
  incomingMessage: string;
  resumeContext?: ResumeContext;
  messageStart?: number;
  resolvingClarificationId?: string;
}): Promise<void> {
  // Si ya hay una clarificación pendiente para esta conversación, el cliente
  // ya recibió el wait_message y está esperando al staff — no se invoca al
  // agente de nuevo (evita que el agente vuelva a preguntar o responda antes
  // de que el staff conteste). El resume todavía no marcó su propia fila como
  // 'answered' al llegar acá (eso pasa recién si runAgentTurn termina bien,
  // para poder reintentar si falla), así que se excluye explícitamente vía
  // `resolvingClarificationId` para no auto-bloquearse.
  const { data: pending, error: pendingError } = await getPendingClarification(
    supabase,
    conversationId,
    resolvingClarificationId
  );

  if (pendingError) {
    throw pendingError;
  }

  if (pending) {
    return;
  }

  const [agentConfigResult, historyResult] = await Promise.all([
    getAgentConfig(supabase),
    getConversationHistory(supabase, conversationId, AGENT_HISTORY_LIMIT),
  ]);

  const { data: agentConfig, error: agentConfigError } = agentConfigResult;
  if (agentConfigError || !agentConfig) {
    throw agentConfigError ?? new Error("agent_config no está configurado");
  }

  const { data: recentMessages, error: historyError } = historyResult;
  if (historyError) {
    throw historyError;
  }

  const history: AgentHistoryMessage[] = (recentMessages ?? [])
    .reverse()
    .map((m) => ({ direction: m.direction as "inbound" | "outbound", content: m.content }));

  const { text: replyText, clarificationRequested } = await runAgent({
    supabase,
    config: agentConfig,
    contact,
    history,
    conversationId,
    incomingMessage,
    resumeContext,
  });

  const messageToSend = clarificationRequested ? agentConfig.wait_message : replyText;
  if (!messageToSend) return;

  const whatsappConfig = await getWhatsappConfig(supabase);
  if (!whatsappConfig) {
    throw new Error("whatsapp_config no está disponible para enviar la respuesta");
  }

  let waMessageId: string;
  let raw: unknown;

  try {
    const sent = await sendWhatsappText({
      phoneNumberId: whatsappConfig.phoneNumberId,
      accessToken: whatsappConfig.accessToken,
      to,
      body: messageToSend,
    });
    waMessageId = sent.waMessageId;
    raw = sent.raw;
  } catch (err) {
    // TODO: eliminar antes de Fase 10 (deploy)
    const isUnauthorized = err instanceof Error && err.message.includes("401");
    if (process.env.NODE_ENV === "development" && isUnauthorized) {
      waMessageId = `local_${Date.now()}`;
      raw = null;
      console.warn(
        JSON.stringify({
          event: "whatsapp_send_401_dev_fallback",
          wa_message_id: waMessageId,
          reply_text: messageToSend,
          ts: new Date().toISOString(),
        })
      );
    } else {
      throw err;
    }
  }

  const { error: outboundError } = await insertOutboundMessage(supabase, {
    conversationId,
    waMessageId,
    content: messageToSend,
    raw,
  });

  if (outboundError) {
    throw outboundError;
  }

  log("agent_reply_sent", {
    conversation_id: conversationId,
    wa_message_id: waMessageId,
    ...(messageStart !== undefined && { latency_ms: Date.now() - messageStart }),
  });
}
