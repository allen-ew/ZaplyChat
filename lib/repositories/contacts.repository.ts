import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/logger";
import { purchaseEntrySchema, type PurchaseEntry } from "@/lib/schemas/order-item";

/**
 * Valida en runtime el shape del jsonb `purchase_history` antes de
 * castearlo, usando purchaseEntrySchema (@/lib/schemas/order-item). Si el
 * valor no es un array, devuelve un array vacío. Si es un array pero
 * algunas entradas están malformadas, conserva las válidas y descarta solo
 * las corruptas (en vez de tirar todo el historial por una sola entrada
 * mala) — se loguea el conteo y los order_id descartados junto con el
 * contact_id si está disponible. order_id no es dato personal, así que no
 * viola la regla de CLAUDE.md de no loguear contenido de mensajes ni datos
 * personales. `contactId` es opcional para no romper la firma pública en
 * callers que no lo tienen a mano.
 */
export function parsePurchaseHistory(value: unknown, contactId?: string): PurchaseEntry[] {
  if (!Array.isArray(value)) return [];

  const discardedIds: unknown[] = [];

  const parsed = value.reduce<PurchaseEntry[]>((valid, item) => {
    const result = purchaseEntrySchema.safeParse(item);
    if (result.success) {
      valid.push(result.data);
    } else {
      const orderId =
        typeof item === "object" && item !== null && "order_id" in item
          ? (item as { order_id?: unknown }).order_id
          : null;
      discardedIds.push(typeof orderId === "string" ? orderId : null);
    }
    return valid;
  }, []);

  if (discardedIds.length > 0) {
    log("purchase_history_entries_discarded", {
      discarded_count: discardedIds.length,
      discarded_order_ids: discardedIds,
      contact_id: contactId ?? null,
    });
  }

  return parsed;
}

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

/**
 * Usada por scripts/test-agent.ts (SCRIPT DE PRUEBA) para levantar un
 * contacto real sin tener que armar uno nuevo a mano.
 */
export async function getFirstContact(supabase: SupabaseClient) {
  return supabase
    .from("contacts")
    .select("id, wa_phone, purchase_history")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
}
