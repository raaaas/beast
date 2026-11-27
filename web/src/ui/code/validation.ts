import type { ValidateResult } from "../../engine/validator";

export type ChipTone = "idle" | "checking" | "ok" | "error";

export interface ChipState {
  tone: ChipTone;
  text: string;
}

export function chipFor(result: ValidateResult | null, checking = false): ChipState {
  if (checking) return { tone: "checking", text: "CHECKING…" };
  if (!result) return { tone: "idle", text: "WAITING FOR INPUT" };
  if (!result.ok) {
    return { tone: "error", text: `ERROR: ${result.error ?? "invalid pattern"}` };
  }
  const events = Number((result.eventsPerCycle ?? 0).toFixed(2));
  return { tone: "ok", text: `OK, ${events} EVENTS PER CYCLE` };
}

export interface Debounced<A extends unknown[]> {
  call: (...args: A) => void;
  cancel: () => void;
}

/** Tiny trailing-edge debounce (no dependency). */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, waitMs: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    call: (...args: A) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, waitMs);
    },
    cancel: () => {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
