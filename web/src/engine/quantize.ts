import type { Quantize } from "../state/types";

/**
 * Next cycle position at which a selection may become audible.
 *
 * Strudel's cyclist queries one whole cycle at a time and swaps patterns at
 * cycle boundaries (verified in @strudel/core/cyclist.mjs). Therefore `now`
 * is the only mode that does not wait; the others round up to their grid.
 * A fresh scheduler (now === 0) starts immediately instead of waiting a bar.
 */
export function nextQuantizeCycle(now: number, quantize: Quantize): number {
  const n = Math.max(0, now);
  if (n === 0 || quantize === "now") return n;
  switch (quantize) {
    case "cycle":
      return Math.floor(n) + 1;
    case "half":
      return (Math.floor(n * 2) + 1) / 2;
    case "beat":
      return (Math.floor(n * 4) + 1) / 4;
  }
}

/**
 * Predicted tap -> audible-onset latency. `scheduledMs` is the quantize wait,
 * `outputLatencyMs` comes from AudioContext.outputLatency/baseLatency.
 */
export function onsetLatencyMs(
  tapCycle: number,
  targetCycle: number,
  cps: number,
  outputLatencyMs: number,
): number {
  const wait = Math.max(0, targetCycle - tapCycle) / Math.max(cps, 0.0001);
  return wait * 1000 + Math.max(0, outputLatencyMs);
}

export function clampBpm(bpm: number): number {
  const clamped = Math.min(200, Math.max(60, bpm));
  return Math.round(clamped * 10) / 10;
}
