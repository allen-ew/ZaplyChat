"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { playClarificationBeep } from "./notification-sound";

function notify() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }

  new Notification("El agente necesita tu ayuda", {
    body: "Hay una consulta esperando respuesta del staff.",
  });
}

/**
 * Sin UI propia: solo escucha INSERT en human_clarification_requests vía
 * Supabase Realtime (Fase 6) y notifica al staff con sonido + Notification
 * API. RLS aplica también a Realtime, así que solo el staff autenticado
 * recibe estos eventos.
 */
export function ClarificationNotifier() {
  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission();
    }

    const supabase = createClient();

    const channel = supabase
      .channel("human_clarification_requests_inserts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "human_clarification_requests" },
        () => {
          playClarificationBeep();
          notify();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return null;
}
