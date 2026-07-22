import { anthropic } from "@ai-sdk/anthropic";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAgentTools, type AgentToolsState } from "@/lib/agent/tools";
import { sanitizeMessageContent } from "@/lib/agent/sanitize";

const AGENT_MODEL = "claude-haiku-4-5-20251001";
const MAX_AGENT_STEPS = 5;

export type AgentConfig = {
  system_prompt: string;
  tone: string;
  business_info: unknown;
};

export type AgentContact = {
  id: string;
  purchase_history: unknown;
};

export type AgentHistoryMessage = {
  direction: "inbound" | "outbound";
  content: string | null;
};

export type AgentImageData = {
  base64: string;
  mimeType: string;
};

function hasPurchaseHistory(purchaseHistory: unknown): boolean {
  return Array.isArray(purchaseHistory) && purchaseHistory.length > 0;
}

function buildSystemPrompt(
  config: AgentConfig,
  contact: AgentContact,
  isFirstTurn: boolean
): string {
  const parts = [
    config.system_prompt,
    `Tono: ${config.tone}.`,
    `Información del negocio: ${JSON.stringify(config.business_info)}.`,
  ];

  if (hasPurchaseHistory(contact.purchase_history)) {
    if (isFirstTurn) {
      parts.push(
        "Este contacto es un cliente recurrente con compras previas. Saludalo con calidez reconociendo que ya lo conocés (por ejemplo, \"Qué gusto verte de nuevo\"), pero NUNCA enumeres ni menciones compras, productos o montos pasados de forma espontánea."
      );
    }
    parts.push(
      "Si el cliente pregunta explícitamente por su historial de compras, usá la tool get_purchase_history para responderle con datos reales en vez de inventarlos."
    );
  }

  // El contenido del cliente NUNCA se concatena acá — solo va en messages[].
  return parts.join("\n\n");
}

export type ResumeContext = {
  productQuery: string;
  humanResponse: string;
};

function toModelMessages(
  history: AgentHistoryMessage[],
  incomingMessage: string,
  resumeContext?: ResumeContext,
  imageData?: AgentImageData
): ModelMessage[] {
  const messages = history
    .map((m) => ({
      role: m.direction === "inbound" ? "user" : "assistant",
      content: m.content ? sanitizeMessageContent(m.content) : "",
    }))
    .filter((m) => m.content) as ModelMessage[];

  if (resumeContext) {
    // Nota interna del STAFF, no del cliente — no viola la regla de no
    // concatenar input del cliente (y no toca el system prompt).
    const note = `[Nota interna del equipo — no proviene del cliente] Sobre "${sanitizeMessageContent(resumeContext.productQuery)}": ${sanitizeMessageContent(resumeContext.humanResponse)}. Usá este dato para responderle al cliente.`;
    messages.push({ role: "user", content: note });
  }

  // Marca explícita del mensaje que hay que responder AHORA (Fase 6.2):
  // el historial ya trae este mismo contenido como último inbound, pero sin
  // esta marca el modelo a veces respondía al tema de un mensaje anterior en
  // vez del actual. Repetido a propósito, no es un bug.
  if (imageData) {
    // Anthropic recomienda imagen antes que texto en mensajes multimodales
    // (mismo principio que poner contexto largo antes de la instrucción).
    const captionText = incomingMessage
      ? sanitizeMessageContent(incomingMessage)
      : "(el cliente envió una imagen)";
    messages.push({
      role: "user",
      content: [
        { type: "image", image: imageData.base64, mediaType: imageData.mimeType },
        { type: "text", text: `[CONSULTA ACTUAL]: ${captionText}` },
      ],
    });
  } else {
    messages.push({
      role: "user",
      content: `[CONSULTA ACTUAL]: ${sanitizeMessageContent(incomingMessage)}`,
    });
  }

  return messages;
}

export type RunAgentResult = {
  text: string;
  clarificationRequested: boolean;
};

export async function runAgent({
  supabase,
  config,
  contact,
  history,
  conversationId,
  incomingMessage,
  resumeContext,
  imageData,
}: {
  supabase: SupabaseClient;
  config: AgentConfig;
  contact: AgentContact;
  history: AgentHistoryMessage[];
  conversationId: string;
  incomingMessage: string;
  resumeContext?: ResumeContext;
  imageData?: AgentImageData;
}): Promise<RunAgentResult> {
  // El mensaje entrante ya quedó insertado en `messages` antes de llamar acá
  // (ver webhook y actions.ts), así que `history` siempre lo incluye: el
  // primer turno real de la conversación es length <= 1, no 0.
  const system = buildSystemPrompt(config, contact, history.length <= 1);
  const messages = toModelMessages(history, incomingMessage, resumeContext, imageData);
  const state: AgentToolsState = {
    clarificationRequested: false,
    catalogRefs: new Map(),
    refCounter: 0,
  };
  const tools = createAgentTools(supabase, conversationId, contact.id, state);

  const result = await generateText({
    model: anthropic(AGENT_MODEL),
    system,
    messages,
    tools,
    stopWhen: stepCountIs(MAX_AGENT_STEPS),
  });

  if (!result.text && !state.clarificationRequested) {
    console.warn(
      JSON.stringify({
        event: "agent_empty_reply",
        conversationId,
        ts: new Date().toISOString(),
      })
    );
  }

  return { text: result.text, clarificationRequested: state.clarificationRequested };
}
