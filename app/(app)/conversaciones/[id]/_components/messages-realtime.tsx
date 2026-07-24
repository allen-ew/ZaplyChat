"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Sin UI propia: escucha INSERT en messages y UPDATE en conversations para
 * esta conversación vía Supabase Realtime (mismo patrón que OrderNotifier,
 * Fase 7) y hace router.refresh() para que el hilo y el estado del bot se
 * mantengan al día sin recargar la página. RLS aplica también a Realtime,
 * así que solo el staff autenticado recibe estos eventos.
 */
export function MessagesRealtime({ conversationId }: { conversationId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    const messagesChannel = supabase
      .channel(`messages_changes_${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          router.refresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    const conversationChannel = supabase
      .channel(`conversation_updates_${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${conversationId}`,
        },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(conversationChannel);
    };
  }, [router, conversationId]);

  return null;
}
