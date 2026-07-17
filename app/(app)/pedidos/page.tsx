import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getOrders, type OrderItem } from "@/lib/repositories/orders.repository";
import { OrderStatusButtons } from "./_components/order-status-buttons";
import type { OrderStatus } from "./actions";

const STATUS_OPTIONS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "Todos" },
  { value: "pending", label: "Pendiente" },
  { value: "dispatched", label: "Despachado" },
  { value: "completed", label: "Completado" },
  { value: "cancelled", label: "Cancelado" },
];

const STATUS_BADGE: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-700",
  dispatched: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-slate-100 text-slate-500",
};

function formatPrice(value: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Bogota",
  }).format(new Date(iso));
}

function formatItems(items: OrderItem[]): string {
  return items.map((item) => `${item.qty}x ${item.name}`).join(", ");
}

function buildFilterHref(status: string, date: string): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (date) params.set("date", date);
  const query = params.toString();
  return query ? `/pedidos?${query}` : "/pedidos";
}

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; date?: string }>;
}) {
  const { status, date } = await searchParams;

  const supabase = await createClient();

  // Droguería Turquesa opera en Bogotá (UTC-05:00, sin DST) — el filtro por
  // fecha tiene que anclarse a ese offset explícito, no a UTC/hora del
  // servidor, o el rango del día queda corrido.
  const dateFrom = date ? `${date}T00:00:00-05:00` : undefined;
  const dateTo = date ? `${date}T23:59:59-05:00` : undefined;

  const { data: orders, error } = await getOrders(supabase, {
    status: status || undefined,
    dateFrom,
    dateTo,
  });

  const currentStatus = status ?? "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Pedidos</h1>
        <p className="mt-1 text-sm text-slate-500">Listado y gestión de pedidos.</p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((option) => (
            <Link
              key={option.value}
              href={buildFilterHref(option.value, date ?? "")}
              className={
                currentStatus === option.value
                  ? "rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white"
                  : "rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              }
            >
              {option.label}
            </Link>
          ))}
        </div>

        <form action="/pedidos" className="flex items-center gap-2">
          {currentStatus && <input type="hidden" name="status" value={currentStatus} />}
          <input
            type="date"
            name="date"
            defaultValue={date ?? ""}
            className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-700"
          />
          <button
            type="submit"
            className="rounded-md border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Filtrar
          </button>
          {date && (
            <Link
              href={buildFilterHref(currentStatus, "")}
              className="text-xs text-slate-500 underline"
            >
              Limpiar fecha
            </Link>
          )}
        </form>
      </div>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          No se pudieron cargar los pedidos. Intentá de nuevo o revisá tu conexión o permisos.
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Productos</th>
              <th className="px-4 py-3">Entrega</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(!orders || orders.length === 0) && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                  {error ? "No se pudieron cargar los pedidos." : "No hay pedidos todavía."}
                </td>
              </tr>
            )}
            {orders?.map((order) => {
              const contact = Array.isArray(order.contacts) ? order.contacts[0] : order.contacts;
              const items = Array.isArray(order.items) ? (order.items as OrderItem[]) : [];
              const orderStatus = order.status as OrderStatus;

              return (
                <tr key={order.id}>
                  <td className="px-4 py-3 text-slate-500">{formatDate(order.created_at)}</td>
                  <td className="px-4 py-3 text-slate-900">
                    {contact?.full_name || contact?.wa_phone || "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatItems(items)}</td>
                  <td className="px-4 py-3 text-slate-500">
                    {order.delivery_type === "delivery"
                      ? `Domicilio${order.delivery_address ? ` — ${order.delivery_address}` : ""}`
                      : "Recogida en tienda"}
                  </td>
                  <td className="px-4 py-3 text-slate-900">
                    {formatPrice(Number(order.total))}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[orderStatus]}`}
                    >
                      {STATUS_OPTIONS.find((o) => o.value === orderStatus)?.label ?? orderStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <OrderStatusButtons orderId={order.id} status={orderStatus} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
