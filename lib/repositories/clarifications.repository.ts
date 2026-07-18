import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClarificationStatus } from "@/lib/types/clarification";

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
  const status: ClarificationStatus = "pending";
  return supabase.from("human_clarification_requests").insert({
    conversation_id: input.conversationId,
    product_query: input.productQuery,
    status,
  });
}

export async function getClarificationById(supabase: SupabaseClient, clarificationId: string) {
  // No filtra por status: el cron de pg_cron puede marcar la fila 'timeout'
  // entre que se muestra el formulario y que el staff responde. El caller
  // (respondClarification) necesita poder leer la fila igual para decidir
  // qué mensaje mostrar según el status.
  return supabase
    .from("human_clarification_requests")
    .select("conversation_id, product_query, status")
    .eq("id", clarificationId)
    .single();
}

export async function updateClarificationAnswered(
  supabase: SupabaseClient,
  input: { clarificationId: string; humanResponse: string }
) {
  const status: ClarificationStatus = "answered";
  return supabase
    .from("human_clarification_requests")
    .update({
      human_response: input.humanResponse,
      status,
      answered_at: new Date().toISOString(),
    })
    .eq("id", input.clarificationId)
    .eq("status", "pending");
}

/**
 * Descarta una clarificación vencida (status='timeout') sin enviar
 * respuesta al cliente: se marca 'answered' con human_response = null para
 * que deje de aparecer en el panel (getPageClarification excluye
 * status='answered'), sin fingir que hubo una respuesta real.
 */
export async function dismissClarification(
  supabase: SupabaseClient,
  clarificationId: string
) {
  const status: ClarificationStatus = "answered";
  return supabase
    .from("human_clarification_requests")
    .update({
      human_response: null,
      status,
      answered_at: new Date().toISOString(),
    })
    .eq("id", clarificationId)
    .eq("status", "timeout")
    .select("id");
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
  // No filtra por status = 'pending': cuando el cron marca la fila 'timeout',
  // debe seguir apareciendo en el panel (con un aviso) en vez de desaparecer
  // silenciosamente. Sí se excluye 'answered': esa fila ya fue resuelta, no
  // es la clarificación "actual" de la conversación aunque sea la más
  // reciente por created_at.
  return supabase
    .from("human_clarification_requests")
    .select("id, product_query, created_at, status")
    .eq("conversation_id", conversationId)
    .neq("status", "answered")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}
