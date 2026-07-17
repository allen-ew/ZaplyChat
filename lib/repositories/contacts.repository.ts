import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderItem } from "@/lib/repositories/orders.repository";

export type PurchaseEntry = {
  order_id: string;
  date: string;
  items: OrderItem[];
  total: number;
};

export async function upsertContact(supabase: SupabaseClient, waPhone: string) {
  return supabase
    .from("contacts")
    .upsert(
      {
        wa_phone: waPhone,
        last_interaction_at: new Date().toISOString(),
      },
      { onConflict: "wa_phone" }
    )
    .select("id, purchase_history")
    .single();
}

export async function listContacts(supabase: SupabaseClient) {
  return supabase
    .from("contacts")
    .select("id, wa_phone, full_name, last_interaction_at, purchase_history")
    .order("last_interaction_at", { ascending: false, nullsFirst: false });
}

export async function getContactDetail(supabase: SupabaseClient, contactId: string) {
  return supabase
    .from("contacts")
    .select(
      "id, wa_phone, full_name, delivery_address, last_interaction_at, created_at, purchase_history"
    )
    .eq("id", contactId)
    .single();
}
