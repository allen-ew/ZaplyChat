import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { listContacts } from "@/lib/repositories/contacts.repository";
import { log } from "@/lib/logger";
import { formatDateTime } from "@/lib/utils/format";
import AlertBanner from "../_components/alert-banner";

function formatTime(iso: string | null): string {
  if (!iso) return "Sin contacto";
  return formatDateTime(iso);
}

function orderCount(purchaseHistory: unknown): number {
  return Array.isArray(purchaseHistory) ? purchaseHistory.length : 0;
}

export default async function ClientesPage() {
  const supabase = await createClient();
  const { data: contacts, error } = await listContacts(supabase);

  if (error) {
    log("contacts_list_fetch_error", { message: error.message });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Clientes</h1>
        <p className="mt-1 text-sm text-slate-500">Historial de contactos y fidelización.</p>
      </div>

      {error && (
        <AlertBanner>
          No se pudieron cargar los clientes. Intentá de nuevo o revisá tu conexión o permisos.
        </AlertBanner>
      )}

      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {(contacts ?? []).length === 0 && (
          <p className="p-4 text-sm text-slate-500">
            {error ? "No se pudieron cargar los clientes." : "Todavía no hay clientes."}
          </p>
        )}

        {(contacts ?? []).map((contact) => (
          <Link
            key={contact.id}
            href={`/clientes/${contact.id}`}
            className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {contact.full_name || contact.wa_phone}
              </p>
              <p className="truncate text-xs text-slate-500">{contact.wa_phone}</p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-xs text-slate-400">
                {formatTime(contact.last_interaction_at)}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                {orderCount(contact.purchase_history)}{" "}
                {orderCount(contact.purchase_history) === 1 ? "pedido" : "pedidos"}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
