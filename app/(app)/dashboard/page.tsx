import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  countConversationsSince,
  getRecentConversations,
} from "@/lib/repositories/conversations.repository";
import { countOrdersSince, countOrdersByStatus } from "@/lib/repositories/orders.repository";
import { log } from "@/lib/logger";
import { formatDateTime } from "@/lib/utils/format";
import AlertBanner from "../_components/alert-banner";
import { DashboardRealtime } from "./_components/dashboard-realtime";

const KPI_WINDOW_DAYS = 30;
const RECENT_CONVERSATIONS_LIMIT = 5;

// Ventana móvil de N días (duración, no fecha de calendario) — no depende de
// timezone. America/Bogota solo importa para MOSTRAR fechas (formatDateTime),
// no para calcular este corte. Vive fuera del componente (no como una
// expresión inline en el render) para que Date.now() no cuente como una
// llamada impura dentro del cuerpo del Server Component.
function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const sinceIso = daysAgoIso(KPI_WINDOW_DAYS);

  const [conversationsResult, ordersResult, pendingOrdersResult, recentConversationsResult] =
    await Promise.all([
      countConversationsSince(supabase, sinceIso),
      countOrdersSince(supabase, sinceIso),
      countOrdersByStatus(supabase, "pending"),
      getRecentConversations(supabase, RECENT_CONVERSATIONS_LIMIT),
    ]);

  const errors = [
    conversationsResult.error,
    ordersResult.error,
    pendingOrdersResult.error,
    recentConversationsResult.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    log("dashboard_kpis_fetch_error", {
      messages: errors.map((e) => e!.message),
    });
  }

  const kpis = [
    { label: "Conversaciones (30 días)", value: conversationsResult.count },
    { label: "Pedidos (30 días)", value: ordersResult.count },
    { label: "Pendientes de despacho", value: pendingOrdersResult.count },
  ];

  const recentConversations = recentConversationsResult.data ?? [];

  return (
    <div className="space-y-6">
      <DashboardRealtime />

      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Resumen general del negocio.</p>
      </div>

      {errors.length > 0 && (
        <AlertBanner>
          No se pudieron cargar algunos datos. Intentá de nuevo o revisá tu conexión o permisos.
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{kpi.label}</p>
            <p className="mt-1 text-3xl font-semibold text-slate-900">{kpi.value ?? "—"}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-medium text-slate-900">Últimas conversaciones</h2>
          <Link href="/conversaciones" className="text-xs text-slate-500 hover:text-slate-700">
            Ver todas
          </Link>
        </div>

        <div className="divide-y divide-slate-200">
          {recentConversations.length === 0 && (
            <p className="p-4 text-sm text-slate-500">Todavía no hay conversaciones.</p>
          )}

          {recentConversations.map((conversation) => (
            <Link
              key={conversation.id}
              href={`/conversaciones/${conversation.id}`}
              className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {conversation.full_name || conversation.wa_phone}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {conversation.last_message_content || "Sin mensajes"}
                </p>
              </div>

              <span className="shrink-0 text-xs text-slate-400">
                {conversation.last_message_at ? formatDateTime(conversation.last_message_at) : ""}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
