"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

async function playBeep() {
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioContextClass();

  if (ctx.state === "suspended") {
    // Sin gesto previo del usuario en la pestaña, el contexto arranca
    // suspendido (autoplay policy) y el resume() puede fallar igual — en ese
    // caso se omite el beep en silencio; la Notification API sigue
    // funcionando como canal de alerta.
    try {
      await ctx.resume();
    } catch {
      return;
    }
    if ((ctx.state as AudioContextState) !== "running") return;
  }

  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

  oscillator.connect(gain);
  gain.connect(ctx.destination);

  oscillator.start();
  oscillator.stop(ctx.currentTime + 0.4);
}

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
          playBeep();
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
