"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Sin UI propia: escucha INSERT en messages y INSERT/UPDATE en conversations
 * vía Supabase Realtime (mismo patrón que MessagesRealtime, Fase 7/13) y hace
 * router.refresh() para que los KPIs y las últimas conversaciones del
 * dashboard se mantengan al día sin recargar la página. RLS aplica también a
 * Realtime, así que solo el staff autenticado recibe estos eventos.
 */
export function DashboardRealtime() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    const messagesChannel = supabase
      .channel("dashboard_messages_changes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    const conversationsChannel = supabase
      .channel("dashboard_conversation_changes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "conversations" },
        () => {
          router.refresh();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations" },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(conversationsChannel);
    };
  }, [router]);

  return null;
}
