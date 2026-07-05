import { anthropic } from "@ai-sdk/anthropic";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import { createCatalogTools } from "@/lib/agent/tools";
import type { createAdminClient } from "@/lib/supabase/admin";

const AGENT_MODEL = "claude-haiku-4-5-20251001";
const MAX_AGENT_STEPS = 5;
const MAX_MESSAGE_LENGTH = 2000;

export type AgentConfig = {
  system_prompt: string;
  tone: string;
  business_info: unknown;
};

export type AgentContact = {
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

function toModelMessages(history: AgentHistoryMessage[]): ModelMessage[] {
  return history
    .map((m) => ({
      role: m.direction === "inbound" ? "user" : "assistant",
      content: m.content ? sanitizeMessageContent(m.content) : "",
    }))
    .filter((m) => m.content) as ModelMessage[];
}

export async function runAgent({
  supabase,
  config,
  contact,
  history,
  conversationId,
}: {
  supabase: ReturnType<typeof createAdminClient>;
  config: AgentConfig;
  contact: AgentContact;
  history: AgentHistoryMessage[];
  conversationId?: string;
}): Promise<string> {
  const system = buildSystemPrompt(config, contact);
  const messages = toModelMessages(history);
  const tools = createCatalogTools(supabase);

  const result = await generateText({
    model: anthropic(AGENT_MODEL),
    system,
    messages,
    tools,
    stopWhen: stepCountIs(MAX_AGENT_STEPS),
  });

  if (!result.text) {
    console.warn(
      JSON.stringify({
        event: "agent_empty_reply",
        conversationId,
        ts: new Date().toISOString(),
      })
    );
  }

  return result.text;
}
