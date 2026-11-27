import { evalScope, repl, type Hap, type Pattern } from "@strudel/core";
import { miniAllStrings } from "@strudel/mini";
import { transpiler } from "@strudel/transpiler";

let ready: Promise<void> | null = null;

async function setup(): Promise<void> {
  ready ??= (async () => {
    miniAllStrings();
    await evalScope(import("@strudel/core"), import("@strudel/mini"), import("@strudel/tonal"));
  })();
  return ready;
}

/**
 * Evaluate a composed program with Strudel's real repl grouping (`$:`/`all()`)
 * but no WebAudio. This is how the gain/mute/solo tests observe the pattern
 * values that superdough would turn into sound.
 */
export async function evaluateProgram(code: string): Promise<Pattern> {
  await setup();
  const testRepl = repl({ defaultOutput: () => {}, getTime: () => 0, transpiler });
  const pattern = await testRepl.evaluate(code, false);
  if (!pattern) throw new Error(`program did not evaluate: ${code}`);
  return pattern;
}

export function onsets(pattern: Pattern, from = 0, to = 1): Hap[] {
  return pattern.queryArc(from, to).filter((hap) => hap.hasOnset());
}

export function control(hap: Hap, name: string): unknown {
  return hap.value[name];
}
