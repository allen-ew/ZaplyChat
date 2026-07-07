"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Sin UI propia: escucha INSERT en messages y UPDATE en conversations vía
 * Supabase Realtime (mismo patrón que OrderNotifier, Fase 7) y hace
 * router.refresh() para que la bandeja de /conversaciones se mantenga al
 * día (nuevo último mensaje, cambios de bot_active) sin recargar la página.
 */
export function ConversationsRealtime() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel("conversations_list_changes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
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
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
