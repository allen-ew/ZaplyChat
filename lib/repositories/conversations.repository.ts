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

export async function listConversations(supabase: SupabaseClient) {
  return supabase.from("conversation_list_items").select("*");
}

export async function getConversationDetail(supabase: SupabaseClient, conversationId: string) {
  return supabase
    .from("conversations")
    .select("bot_active, contact_id, contacts(id, full_name, wa_phone)")
    .eq("id", conversationId)
    .single();
}

export async function updateBotActive(
  supabase: SupabaseClient,
  conversationId: string,
  active: boolean
) {
  return supabase
    .from("conversations")
    .update({
      bot_active: active,
      handoff_reason: active ? null : "manual_staff",
    })
    .eq("id", conversationId);
}
