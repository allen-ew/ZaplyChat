import type { SupabaseClient } from "@supabase/supabase-js";

export async function resolveConversation(
  supabase: SupabaseClient,
  contactId: string,
  sessionHours: number
) {
  return supabase.rpc("resolve_conversation", {
    p_contact_id: contactId,
    p_session_hours: sessionHours,
  });
}

export async function getConversationBotActive(
  supabase: SupabaseClient,
  conversationId: string
) {
  return supabase
    .from("conversations")
    .select("bot_active")
    .eq("id", conversationId)
    .single();
}
