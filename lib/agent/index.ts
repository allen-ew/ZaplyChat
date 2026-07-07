import { anthropic } from "@ai-sdk/anthropic";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAgentTools } from "@/lib/agent/tools";

const AGENT_MODEL = "claude-haiku-4-5-20251001";
const MAX_AGENT_STEPS = 5;
const MAX_MESSAGE_LENGTH = 2000;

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

// Defensa contra prompt injection: recorta longitud y quita caracteres de
// control antes de que el contenido del cliente entre al array messages[].
function sanitizeMessageContent(content: string): string {
  // Quita caracteres de control (conserva espacios normales) antes de
  // incluir el mensaje del cliente en messages[].
  let out = "";
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    if (code >= 32 && code !== 127) out += content[i];
  }
  return out.trim().slice(0, MAX_MESSAGE_LENGTH);
}

function hasPurchaseHistory(purchaseHistory: unknown): boolean {
  return Array.isArray(purchaseHistory) && purchaseHistory.length > 0;
}

function buildSystemPrompt(config: AgentConfig, contact: AgentContact): string {
  const parts = [
    config.system_prompt,
    `Tono: ${config.tone}.`,
    `Información del negocio: ${JSON.stringify(config.business_info)}.`,
  ];

  if (hasPurchaseHistory(contact.purchase_history)) {
    parts.push("Este contacto es un cliente recurrente con compras previas.");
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
  resumeContext?: ResumeContext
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
  messages.push({
    role: "user",
    content: `[CONSULTA ACTUAL]: ${sanitizeMessageContent(incomingMessage)}`,
  });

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
}: {
  supabase: SupabaseClient;
  config: AgentConfig;
  contact: AgentContact;
  history: AgentHistoryMessage[];
  conversationId: string;
  incomingMessage: string;
  resumeContext?: ResumeContext;
}): Promise<RunAgentResult> {
  const system = buildSystemPrompt(config, contact);
  const messages = toModelMessages(history, incomingMessage, resumeContext);
  const state = { clarificationRequested: false };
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
