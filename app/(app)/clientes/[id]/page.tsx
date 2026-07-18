import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getContactDetail, parsePurchaseHistory } from "@/lib/repositories/contacts.repository";
import { log } from "@/lib/logger";
import { formatCurrency, formatDate as formatDateUtil } from "@/lib/utils/format";
import AlertBanner from "../../_components/alert-banner";

type Props = { params: Promise<{ id: string }> };

function formatDate(iso: string | null): string {
  if (!iso) return "Sin fecha";
  return formatDateUtil(iso);
}

export default async function ClienteDetallePage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: contact, error } = await getContactDetail(supabase, id);

  if (error) {
    log("contact_detail_fetch_error", { contact_id: id, message: error.message });
  }

  const history = parsePurchaseHistory(contact?.purchase_history, id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/clientes"
          className="mb-1 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
        >
          ← Volver
        </Link>
        <h1 className="text-2xl font-semibold text-slate-900">
          {contact?.full_name || contact?.wa_phone || "Cliente"}
        </h1>
        {contact?.full_name && (
          <p className="mt-1 text-sm text-slate-500">{contact.wa_phone}</p>
        )}
        {contact?.delivery_address && (
          <p className="mt-1 text-sm text-slate-500">{contact.delivery_address}</p>
        )}
        <p className="mt-1 text-xs text-slate-400">
          Cliente desde {formatDate(contact?.created_at ?? null)}
        </p>
      </div>

      {error && (
        <AlertBanner>
          No se pudo cargar el cliente. Intentá de nuevo o revisá tu conexión o permisos.
        </AlertBanner>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-900">Historial de compras</h2>

        {history.length === 0 && (
          <p className="text-sm text-slate-500">
            {error ? "No se pudo cargar el historial de compras." : "Sin compras registradas."}
          </p>
        )}

        {history.length > 0 && (
          <div className="divide-y divide-slate-200">
            {history.map((entry) => (
              <div key={entry.order_id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">{formatDate(entry.date)}</span>
                  <span className="text-sm font-medium text-slate-900">
                    {formatCurrency(entry.total)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {entry.items.map((item) => `${item.name} × ${item.qty}`).join(", ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
