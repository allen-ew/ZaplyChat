import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderItem } from "@/lib/schemas/order-item";

export type InsertOrderInput = {
  contactId: string;
  conversationId: string;
  items: OrderItem[];
  total: number;
  deliveryType: "pickup" | "delivery";
  deliveryAddress?: string;
};

export async function insertOrder(supabase: SupabaseClient, input: InsertOrderInput) {
  return supabase
    .from("orders")
    .insert({
      contact_id: input.contactId,
      conversation_id: input.conversationId,
      items: input.items,
      total: input.total,
      delivery_type: input.deliveryType,
      delivery_address: input.deliveryAddress ?? null,
    })
    .select("id, created_at")
    .single();
}

export type OrdersFilter = {
  status?: string;
  dateFrom?: string;
  dateTo?: string;
};

export async function getOrders(supabase: SupabaseClient, filter: OrdersFilter = {}) {
  let query = supabase
    .from("orders")
    .select("id, items, total, delivery_type, delivery_address, status, notes, created_at, contacts(wa_phone, full_name)")
    .order("created_at", { ascending: false })
    // Límite de seguridad, no paginación real.
    // TODO Fase 2: paginación UI real.
    .limit(200);

  if (filter.status) {
    query = query.eq("status", filter.status);
  }
  if (filter.dateFrom) {
    query = query.gte("created_at", filter.dateFrom);
  }
  if (filter.dateTo) {
    query = query.lte("created_at", filter.dateTo);
  }

  return query;
}

/**
 * UPDATE atómico condicionado al estado actual (WHERE status = currentStatus)
 * para evitar la carrera check-then-act de un SELECT previo separado del
 * UPDATE — si nadie matchea, `data` viene vacío y el caller sabe que la
 * transición ya no es válida (otro cambio la corrió primero).
 */
export async function updateOrderStatus(
  supabase: SupabaseClient,
  orderId: string,
  currentStatus: "pending" | "dispatched" | "completed" | "cancelled",
  newStatus: "pending" | "dispatched" | "completed" | "cancelled"
) {
  return supabase
    .from("orders")
    .update({ status: newStatus })
    .eq("id", orderId)
    .eq("status", currentStatus)
    .select("id");
}

export async function countOrdersSince(supabase: SupabaseClient, sinceIso: string) {
  return supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .gte("created_at", sinceIso);
}

// Sin filtro de fecha a propósito: "pendientes de despacho" es un estado
// operativo actual (cuántos hay que despachar HOY), no una métrica histórica
// de los últimos 30 días.
export async function countOrdersByStatus(supabase: SupabaseClient, status: string) {
  return supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("status", status);
}

export async function getOrderCurrentStatus(supabase: SupabaseClient, orderId: string) {
  return supabase.from("orders").select("status").eq("id", orderId).single();
}

export async function getContactPurchaseHistory(supabase: SupabaseClient, contactId: string) {
  return supabase.from("contacts").select("purchase_history").eq("id", contactId).single();
}

/**
 * Apila una entrada en contacts.purchase_history con un único UPDATE atómico
 * (función append_purchase_history, ver supabase/migrations) en vez de
 * SELECT + push en JS + UPDATE — ese patrón era una condición de carrera
 * bajo pedidos concurrentes del mismo contacto (el segundo UPDATE podía
 * pisar la entrada agregada por el primero).
 */
export async function updateContactPurchaseHistory(
  supabase: SupabaseClient,
  contactId: string,
  entry: { order_id: string; date: string; items: OrderItem[]; total: number }
) {
  return supabase.rpc("append_purchase_history", {
    p_contact_id: contactId,
    p_entry: entry,
  });
}
