export type AudioEngineId = "daw" | "strudel" | "launchpad" | "lyria";

const stopHandlers = new Map<AudioEngineId, () => void>();

/** Register an audio engine's stop callback so cross-tab playback never overlaps unintentionally. */
export function registerAudioEngine(id: AudioEngineId, stop: () => void): () => void {
  stopHandlers.set(id, stop);
  return () => {
    if (stopHandlers.get(id) === stop) {
      stopHandlers.delete(id);
    }
  };
}

/** Stop every OTHER registered audio engine before the active engine begins playback. */
export function claimAudioFocus(activeId: AudioEngineId): void {
  for (const [id, stop] of stopHandlers.entries()) {
    if (id === activeId) continue;
    try {
      stop();
    } catch {
      // Never let a sibling engine error block playback
    }
  }
}

/** Immediately silence every registered audio engine (used by global Stop / Panic). */
export function stopAllAudioEngines(): void {
  for (const stop of stopHandlers.values()) {
    try {
      stop();
    } catch {
      // ignore
    }
  }
}

/**
 * Smooth polyphonic headroom scaler so layering many tracks/pads simultaneously
 * stays punchy and clear without digital clipping or OS/compressor ducking.
 */
export function computePolyphonyHeadroom(activeCount: number, floor = 0.38): number {
  const n = Math.max(0, Math.floor(activeCount));
  if (n <= 1) return 1;
  if (n === 2) return 0.94;
  const scaled = 1 / Math.pow(n / 1.5, 0.36);
  return Math.max(floor, Math.min(1, Math.round(scaled * 1000) / 1000));
}

/** Smooth soft-clipper WaveShaper curve mapping [-1, 1] with gentle saturation near ceiling. */
export function createSoftLimiterCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(samples);
  const k = 1.45;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}
