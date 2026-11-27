#!/usr/bin/env node
/**
 * Build web/src/lib/snippetSidecar.gen.json from the vendored collection.
 *
 * Network-dependent snippets are flagged with the same regex family used by the
 * old build notes. Offline-safe snippets are evaluated with the real Strudel
 * bundle (same jsdom/transpiler harness as train/validate.mjs), never at app
 * runtime. Run from the repo root or web/:
 *   node web/scripts/build-snippet-sidecar.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NETWORK_RE, flattenSnippets } from "./snippet-source.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, "..");
const ROOT = resolve(WEB, "..");
const SOURCE = join(ROOT, "vendor", "strudel-snippets", "strudel-snippets.json");
const OUTPUT = join(WEB, "src", "lib", "snippetSidecar.gen.json");
const TIMEOUT_MS = 300;

async function loadStrudel() {
  const { JSDOM } = await import(pathToFileURL(join(WEB, "node_modules", "jsdom", "lib", "api.js")).href);
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
  });
  return import(pathToFileURL(join(WEB, "node_modules", "@strudel", "web", "dist", "index.mjs")).href);
}

function timeout(promise) {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`validation timed out after ${TIMEOUT_MS} ms`)), TIMEOUT_MS);
    promise.then(
      (value) => { clearTimeout(timer); resolvePromise(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function main() {
  const tree = JSON.parse(readFileSync(SOURCE, "utf8")).snippets;
  const raw = [];
  for (const [category, node] of Object.entries(tree)) flattenSnippets(node, [category], raw);

  const strudel = await loadStrudel();
  strudel.miniAllStrings();
  await strudel.evalScope(strudel);
  // Warm the transpiler/evaluator so the first real snippet does not pay the
  // module-init cost inside the 300 ms validation window.
  try {
    const { output } = strudel.transpiler('s("bd")', {});
    await new Function(`"use strict"; return (async () => { ${output} })();`)();
  } catch {
    // Best effort; the real rows still report their own errors.
  }
  const rows = [];
  const failures = [];
  let offlineSafe = 0;
  let valid = 0;

  for (const snippet of raw) {
    const offline = !NETWORK_RE.test(snippet.text);
    if (!offline) {
      rows.push({ ...snippet, offlineSafe: false, valid: false, error: "needs external samples" });
      continue;
    }
    offlineSafe++;
    try {
      const result = await timeout((async () => {
        const { output } = strudel.transpiler(snippet.text, {});
        const run = new Function(`"use strict"; return (async () => { ${output} })();`);
        const pattern = await run();
        if (!strudel.isPattern(pattern)) return { ok: false, error: "code did not produce a pattern" };
        const onsets = pattern.queryArc(0, 2).filter((hap) => hap.hasOnset()).length / 2;
        if (onsets < 1) return { ok: false, error: "pattern has no events" };
        return { ok: true, eventsPerCycle: onsets };
      })());
      if (result.ok) {
        valid++;
        rows.push({ ...snippet, offlineSafe: true, valid: true, eventsPerCycle: result.eventsPerCycle });
      } else {
        failures.push({ name: snippet.name, path: snippet.path, error: result.error });
        rows.push({ ...snippet, offlineSafe: true, valid: false, error: result.error });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push({ name: snippet.name, path: snippet.path, error: message });
      rows.push({ ...snippet, offlineSafe: true, valid: false, error: message });
    }
  }

  writeFileSync(OUTPUT, `${JSON.stringify(rows, null, 2)}\n`);
  console.log(JSON.stringify({
    snippets: raw.length,
    offlineSafe,
    offlineUnsafe: raw.length - offlineSafe,
    valid,
    invalidOfflineSafe: offlineSafe - valid,
    output: OUTPUT,
    failures,
  }, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
