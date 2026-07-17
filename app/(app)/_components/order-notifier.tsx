"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { playOrderChime } from "./notification-sound";

function notify() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }

  new Notification("Nuevo pedido", {
    body: "Se registró un nuevo pedido en /pedidos.",
  });
}

/**
 * Sin UI propia: escucha INSERT en orders vía Supabase Realtime (Fase 7) y
 * notifica al staff con un sonido distinto al de clarificaciones + la
 * Notification API. router.refresh() mantiene /pedidos al día sin recargar
 * la página. RLS aplica también a Realtime, así que solo el staff
 * autenticado recibe estos eventos.
 */
export function OrderNotifier() {
  const router = useRouter();

  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission();
    }

    const supabase = createClient();

    const channel = supabase
      .channel("orders_inserts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "orders" },
        () => {
          playOrderChime();
          notify();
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
