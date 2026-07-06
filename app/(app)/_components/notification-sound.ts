let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioContext) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioContext = new AudioContextClass();
  }
  return sharedAudioContext;
}

/**
 * Reproduce un tono. Sin gesto previo del usuario en la pestaña, el
 * AudioContext arranca suspendido (autoplay policy) y el resume() puede
 * fallar igual — en ese caso se omite el sonido en silencio; la Notification
 * API sigue funcionando como canal de alerta.
 */
async function ensureRunning(ctx: AudioContext): Promise<boolean> {
  if (ctx.state !== "suspended") return true;
  try {
    await ctx.resume();
  } catch {
    return false;
  }
  return (ctx.state as AudioContextState) === "running";
}

function scheduleTone(ctx: AudioContext, frequency: number, startTime: number, duration: number) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.2, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  oscillator.connect(gain);
  gain.connect(ctx.destination);

  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

export async function playClarificationBeep() {
  const ctx = getAudioContext();
  if (!(await ensureRunning(ctx))) return;
  scheduleTone(ctx, 880, ctx.currentTime, 0.4);
}

export async function playOrderChime() {
  const ctx = getAudioContext();
  if (!(await ensureRunning(ctx))) return;
  const base = ctx.currentTime;
  scheduleTone(ctx, 587, base, 0.18);
  scheduleTone(ctx, 784, base + 0.2, 0.3);
}
