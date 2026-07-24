import type { SupabaseClient } from "@supabase/supabase-js";

export type UpsertInboundMessageInput = {
  conversationId: string;
  waMessageId: string;
  content: string | null;
  raw: unknown;
};

export type InsertOutboundMessageInput = {
  conversationId: string;
  waMessageId: string;
  content: string;
  raw: unknown;
  sender?: "bot" | "human";
};

export async function upsertInboundMessage(
  supabase: SupabaseClient,
  input: UpsertInboundMessageInput
) {
  return supabase
    .from("messages")
    .upsert(
      {
        conversation_id: input.conversationId,
        wa_message_id: input.waMessageId,
        direction: "inbound",
        sender: "contact",
        content: input.content,
        raw: input.raw,
      },
      { onConflict: "wa_message_id", ignoreDuplicates: true }
    )
    .select("id");
}

export async function getConversationHistory(
  supabase: SupabaseClient,
  conversationId: string,
  limit: number
) {
  return supabase
    .from("messages")
    .select("direction, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
}

export async function insertOutboundMessage(
  supabase: SupabaseClient,
  input: InsertOutboundMessageInput
) {
  return supabase.from("messages").insert({
    conversation_id: input.conversationId,
    wa_message_id: input.waMessageId,
    direction: "outbound",
    sender: input.sender ?? "bot",
    content: input.content,
    raw: input.raw,
  });
}

export async function getConversationMessages(supabase: SupabaseClient, conversationId: string) {
  return supabase
    .from("messages")
    .select("id, direction, sender, content, media_url, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
}

export async function updateMessageMediaUrl(
  supabase: SupabaseClient,
  waMessageId: string,
  mediaUrl: string
) {
  return supabase.from("messages").update({ media_url: mediaUrl }).eq("wa_message_id", waMessageId);
}
