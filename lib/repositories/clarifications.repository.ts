import type { SupabaseClient } from "@supabase/supabase-js";

export async function getPendingClarification(
  supabase: SupabaseClient,
  conversationId: string,
  excludeClarificationId?: string
) {
  let query = supabase
    .from("human_clarification_requests")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("status", "pending");

  if (excludeClarificationId) {
    query = query.neq("id", excludeClarificationId);
  }

  return query.maybeSingle();
}

export async function insertClarification(
  supabase: SupabaseClient,
  input: { conversationId: string; productQuery: string }
) {
  return supabase.from("human_clarification_requests").insert({
    conversation_id: input.conversationId,
    product_query: input.productQuery,
    status: "pending",
  });
}

export async function getClarificationById(supabase: SupabaseClient, clarificationId: string) {
  return supabase
    .from("human_clarification_requests")
    .select("conversation_id, product_query")
    .eq("id", clarificationId)
    .eq("status", "pending")
    .single();
}

export async function updateClarificationAnswered(
  supabase: SupabaseClient,
  input: { clarificationId: string; humanResponse: string }
) {
  return supabase
    .from("human_clarification_requests")
    .update({
      human_response: input.humanResponse,
      status: "answered",
      answered_at: new Date().toISOString(),
    })
    .eq("id", input.clarificationId);
}

export async function getConversationWithContact(
  supabase: SupabaseClient,
  conversationId: string
) {
  return supabase
    .from("conversations")
    .select("contact_id, contacts(id, wa_phone, purchase_history)")
    .eq("id", conversationId)
    .single();
}

export async function getPageClarification(supabase: SupabaseClient, conversationId: string) {
  return supabase
    .from("human_clarification_requests")
    .select("id, product_query, created_at")
    .eq("conversation_id", conversationId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}
