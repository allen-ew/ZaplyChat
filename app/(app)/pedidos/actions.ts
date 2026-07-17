"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrderCurrentStatus, updateOrderStatus } from "@/lib/repositories/orders.repository";
import { extractErrorMessage } from "@/lib/utils/errors";

export type OrderStatus = "pending" | "dispatched" | "completed" | "cancelled";

// Mismo mapa que app/(app)/pedidos/_components/order-status-buttons.tsx —
// el cliente solo lo usa para decidir qué botones mostrar, la validación
// real de la transición tiene que pasar por acá antes de tocar la DB.
const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["dispatched", "cancelled"],
  dispatched: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export async function updateOrderStatusAction(orderId: string, status: OrderStatus) {
  const supabase = await createClient();

  const { data: order, error: fetchError } = await getOrderCurrentStatus(supabase, orderId);

  if (fetchError || !order) {
    console.error("updateOrderStatusAction: fallo al leer el estado actual del pedido", {
      message: extractErrorMessage(fetchError ?? new Error("order_not_found")),
      order_id: orderId,
    });
    return { error: "No se pudo actualizar el estado del pedido." };
  }

  const currentStatus = order.status as OrderStatus;

  if (!NEXT_STATUSES[currentStatus].includes(status)) {
    return { error: "Esa transición de estado no está permitida." };
  }

  const { data: updated, error } = await updateOrderStatus(
    supabase,
    orderId,
    currentStatus,
    status
  );

  if (error) {
    console.error("updateOrderStatusAction: fallo al actualizar el pedido", {
      message: extractErrorMessage(error),
      order_id: orderId,
    });
    return { error: "No se pudo actualizar el estado del pedido." };
  }

  if (!updated || updated.length === 0) {
    return {
      error: "El pedido ya cambió de estado en otra sesión. Recargá la página e intentá de nuevo.",
    };
  }

  revalidatePath("/pedidos");
  return { success: true };
}
