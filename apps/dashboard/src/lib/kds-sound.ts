"use client";

type AudioContextCtor = typeof AudioContext;

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor: AudioContextCtor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor })
      .webkitAudioContext;
  if (!Ctor) return null;

  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  return audioCtx;
}

/** Desbloqueia o contexto de áudio a partir de um clique/toque do operador na tela. */
export async function unlockKdsAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  peakGain: number,
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Alerta sonoro ascendente (dois toques claros) quando chega um novo pedido na praça. */
export function playKdsNewOrderChime(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  try {
    playTone(ctx, 880, 0, 0.16, "triangle", 0.22);
    playTone(ctx, 1174.66, 0.14, 0.26, "triangle", 0.24);
  } catch {
    // Ignora falhas de dispositivo de áudio para não interromper a fila
  }
}

/** Alerta sonoro descendente (grave) quando um pedido em preparo é cancelado. */
export function playKdsCanceledAlert(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  try {
    playTone(ctx, 440, 0, 0.18, "sawtooth", 0.16);
    playTone(ctx, 311.13, 0.2, 0.28, "sawtooth", 0.18);
  } catch {
    // Ignora falhas de dispositivo de áudio
  }
}
