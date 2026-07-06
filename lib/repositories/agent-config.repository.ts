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
