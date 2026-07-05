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
  resumeContext,
  messageStart,
  resolvingClarificationId,
}: {
  supabase: SupabaseClient;
  conversationId: string;
  to: string;
  contact: AgentContact;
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
  let pendingQuery = supabase
    .from("human_clarification_requests")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("status", "pending");

  if (resolvingClarificationId) {
    pendingQuery = pendingQuery.neq("id", resolvingClarificationId);
  }

  const { data: pending, error: pendingError } = await pendingQuery.maybeSingle();

  if (pendingError) {
    throw pendingError;
  }

  if (pending) {
    return;
  }

  const [agentConfigResult, historyResult] = await Promise.all([
    supabase
      .from("agent_config")
      .select("system_prompt, tone, business_info, wait_message")
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("messages")
      .select("direction, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(AGENT_HISTORY_LIMIT),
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

  const { error: outboundError } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    wa_message_id: waMessageId,
    direction: "outbound",
    sender: "bot",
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
