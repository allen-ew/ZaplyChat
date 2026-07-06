import type { SupabaseClient } from "@supabase/supabase-js";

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
