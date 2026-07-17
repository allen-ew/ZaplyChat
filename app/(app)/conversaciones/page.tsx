import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { listConversations } from "@/lib/repositories/conversations.repository";
import { ConversationsRealtime } from "./_components/conversations-realtime";
import { log } from "@/lib/logger";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function truncate(text: string | null, max: number): string {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

export default async function ConversacionesPage() {
  const supabase = await createClient();
  const { data: conversations, error } = await listConversations(supabase);

  if (error) {
    log("conversations_list_fetch_error", { message: error.message });
  }

  return (
    <div className="space-y-6">
      <ConversationsRealtime />

      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Conversaciones</h1>
        <p className="mt-1 text-sm text-slate-500">Gestión de conversaciones por WhatsApp.</p>
      </div>

      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {(conversations ?? []).length === 0 && (
          <p className="p-4 text-sm text-slate-500">Todavía no hay conversaciones.</p>
        )}

        {(conversations ?? []).map((conversation) => (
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
                {conversation.last_message_direction === "outbound" ? "Vos: " : ""}
                {truncate(conversation.last_message_content, 60) || "Sin mensajes"}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-xs text-slate-400">
                {formatTime(conversation.last_message_at)}
              </span>
              {conversation.bot_active === false && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                  Atención manual
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
