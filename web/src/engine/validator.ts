import * as strudelWeb from "@strudel/web";
import type { Pattern } from "@strudel/web";
import { ensureReplGlobals, startPatternCollect, stopPatternCollect } from "./replGlobals";
import type { Hap } from "@strudel/web";

const { evalScope, isPattern, miniAllStrings, transpiler } = strudelWeb;

/**
 * Dry-run pattern validator (spec section 5). Parses and evaluates code with
 * Strudel's own transpiler, then queries two cycles and returns a preview.
 *
 * Sandbox limits: no audio graph is started and no network is touched, but the
 * code runs in the page's JS context with Strudel globals installed. A
 * synchronous infinite loop cannot be interrupted by the 300 ms Promise
 * timeout (JS is single threaded); moving this into a terminate-able Web Worker
 * is an M2 task.
 */

export interface Ev {
  /** onset in cycles */
  start: number;
  /** end in cycles */
  end: number;
  value: unknown;
}

export interface ValidateResult {
  ok: boolean;
  error?: string;
  eventsPerCycle?: number;
  preview?: Ev[];
}

export const VALIDATE_TIMEOUT_MS = 300;
const PREVIEW_EVENTS = 16;

let scopeReady: Promise<void> | null = null;

async function ensureScope(): Promise<void> {
  scopeReady ??= (async () => {
    ensureReplGlobals();
    miniAllStrings();
    await evalScope(strudelWeb);
  })();
  return scopeReady;
}

/**
 * Mirrors @strudel/core/evaluate.mjs safeEval: the transpiler returns a function
 * body ending in `return`, which is run with Strudel's globals installed by
 * evalScope(). We cannot import @strudel/core directly: @strudel/web is a
 * pre-bundled copy of core+mini+tonal+webaudio, and importing both would execute
 * two Strudel cores in the app (seen as the "loaded more than once" warning).
 */
async function dryEvaluate(code: string): Promise<Pattern[]> {
  ensureReplGlobals();
  const { output } = transpiler(code, {});
  const run = new Function(`"use strict"; return (async () => { ${output} })();`);
  const collected = startPatternCollect();
  let returned: unknown;
  try {
    returned = await (run as () => Promise<unknown>)();
  } finally {
    stopPatternCollect();
  }
  if (collected.length > 0) return collected;
  return isPattern(returned) ? [returned] : [];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toEv(hap: Hap): Ev {
  return {
    start: hap.whole.begin.valueOf(),
    end: hap.whole.end.valueOf(),
    value: hap.value,
  };
}

async function dryRun(code: string): Promise<ValidateResult> {
  await ensureScope();
  const patterns = await dryEvaluate(code);
  if (patterns.length === 0) {
    return { ok: false, error: "code did not produce a pattern" };
  }

  const haps = patterns.flatMap((pattern) => pattern.queryArc(0, 2));
  const onsets = haps.filter((hap) => hap.hasOnset());
  const eventsPerCycle = onsets.length / 2;
  const intentionallySilent = code.trim() === "silence";
  const preview = haps.slice(0, PREVIEW_EVENTS).map(toEv);

  if (onsets.length === 0 && !intentionallySilent) {
    return { ok: false, error: "pattern has no events", eventsPerCycle, preview };
  }
  return { ok: true, eventsPerCycle, preview };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`validation timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export async function validateCode(code: string): Promise<ValidateResult> {
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, error: "empty code" };
  try {
    return await withTimeout(dryRun(trimmed), VALIDATE_TIMEOUT_MS);
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
