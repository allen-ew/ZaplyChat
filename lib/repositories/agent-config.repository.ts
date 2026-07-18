import type { SupabaseClient } from "@supabase/supabase-js";

export async function getAgentConfig(supabase: SupabaseClient) {
  return supabase
    .from("agent_config")
    .select("system_prompt, tone, business_info, wait_message")
    .eq("id", 1)
    .maybeSingle();
}

export async function getAgentConfigTimeout(supabase: SupabaseClient) {
  return supabase
    .from("agent_config")
    .select("clarification_timeout_minutes")
    .eq("id", 1)
    .maybeSingle();
}

export async function getAgentConfigForEdit(supabase: SupabaseClient) {
  return supabase
    .from("agent_config")
    .select(
      "system_prompt, tone, handoff_message, wait_message, clarification_timeout_minutes, business_info"
    )
    .eq("id", 1)
    .maybeSingle();
}

export type UpdateAgentConfigInput = {
  systemPrompt: string;
  tone: string;
  handoffMessage: string;
  waitMessage: string;
  clarificationTimeoutMinutes: number;
  businessInfo: unknown;
};

export async function updateAgentConfig(
  supabase: SupabaseClient,
  input: UpdateAgentConfigInput
) {
  return supabase
    .from("agent_config")
    .update({
      system_prompt: input.systemPrompt,
      tone: input.tone,
      handoff_message: input.handoffMessage,
      wait_message: input.waitMessage,
      clarification_timeout_minutes: input.clarificationTimeoutMinutes,
      business_info: input.businessInfo,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
}
