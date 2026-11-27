import type { Quantize } from "../state/types";

/** One tap-to-onset measurement, logged to the console and the status chip. */
export interface LatencySample {
  mode: Quantize;
  tapCycle: number;
  targetCycle: number;
  /** quantize wait predicted from cycles (ms) */
  scheduledMs: number;
  /** wall time until the ticker observed the target cycle (ms) */
  detectedMs: number;
  /** predicted tap -> audible onset, incl. output device latency (ms) */
  audibleMs: number;
  outputLatencyMs: number;
  at: number;
}

export interface PendingLatency {
  tapPerf: number;
  tapCycle: number;
  targetCycle: number;
  scheduledMs: number;
  outputLatencyMs: number;
  mode: Quantize;
}

export function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
