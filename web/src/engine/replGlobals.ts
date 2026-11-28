import * as strudelWeb from "@strudel/web";

import type { Pattern } from "@strudel/web";

let collector: Pattern[] | null = null;

let installed = false;

/**
 * Strudel's REPL installs `setcps`/`setcpm`/`all`/`hush` and the `.p`/`.q`
 * pattern registration methods before evaluating song text. BEAST evaluates
 * code directly with @strudel/web, so install the same minimal globals once.
 * They are no-ops here: the engine keeps its own transport/CPS.
 */
export function startPatternCollect(): Pattern[] {
  const patterns: Pattern[] = [];
  collector = patterns;
  return patterns;
}

export function stopPatternCollect(): void {
  collector = null;
}

export function ensureReplGlobals(): void {
  if (installed) return;
  installed = true;
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const name of ["setcps", "setcpm", "setbpm", "setCps", "all", "hush"]) {
    if (typeof globals[name] !== "function") globals[name] = () => {};
  }
  const patternClass = strudelWeb.Pattern as unknown as { prototype?: Record<string, unknown> } | undefined;
  const prototype = patternClass?.prototype;
  if (prototype) prototype.p = function register() {
    if (collector) collector.push(this as unknown as Pattern);
    return this;
  };
  if (prototype && typeof prototype.q !== "function") {
    prototype.q = function ignore() {
      return this;
    };
  }
}
