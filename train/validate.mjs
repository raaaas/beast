#!/usr/bin/env node
/**
 * Node validator for M7-generated Strudel patterns.
 *
 * Loads the actual @strudel/web bundle installed in beast/web/node_modules,
 * using jsdom for the browser globals Strudel touches at import time. The
 * evaluation path mirrors web/src/engine/validator.ts (transpiler + Function +
 * queryArc) with the same 300 ms promise timeout.
 *
 * Usage:
 *   node train/validate.mjs --in raw.jsonl --out valid.jsonl --field code
 *   node train/validate.mjs --selftest
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const NM = join(ROOT, "web", "node_modules");
const TIMEOUT_MS = 300;

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(name);
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback;
}
const has = (name) => process.argv.includes(name);

async function loadStrudel() {
  const { JSDOM } = await import(pathToFileURL(join(NM, "jsdom", "lib", "api.js")).href);
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
  });
  return import(pathToFileURL(join(NM, "@strudel", "web", "dist", "index.mjs")).href);
}

let scopeReady = null;
async function scope(strudel) {
  scopeReady ??= (async () => {
    strudel.miniAllStrings();
    await strudel.evalScope(strudel);
  })();
  return scopeReady;
}

function timeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`validation timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export async function makeValidator() {
  const strudel = await loadStrudel();
  await scope(strudel);
  return async function validate(code) {
    const trimmed = String(code ?? "").trim();
    if (!trimmed) return { ok: false, error: "empty code", eventsPerCycle: 0 };
    try {
      const result = await timeout((async () => {
        const { output } = strudel.transpiler(trimmed, {});
        const run = new Function(`"use strict"; return (async () => { ${output} })();`);
        const pattern = await run();
        if (!strudel.isPattern(pattern)) return { ok: false, error: "code did not produce a pattern", eventsPerCycle: 0 };
        const haps = pattern.queryArc(0, 2);
        const onsets = haps.filter((hap) => hap.hasOnset()).length / 2;
        const silent = trimmed === "silence";
        if (onsets < 1 && !silent) return { ok: false, error: "pattern has no events", eventsPerCycle: 0 };
        return { ok: true, eventsPerCycle: onsets };
      })(), TIMEOUT_MS);
      return result;
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error), eventsPerCycle: 0 };
    }
  };
}

function readJsonl(path) {
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function writeJsonl(path, rows) {
  writeFileSync(path, rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""));
}

async function selftest() {
  const good = [
    's("sbd").struct("x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~")',
    's("cp").struct("~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~").gain(0.8)',
    's("hh").struct("~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~").gain(0.75)',
    'stack(s("sbd").struct("x ~ ~ ~ x ~ ~ ~"), s("cp").struct("~ ~ ~ ~ x ~ ~ ~")).swingBy(0.12, 4)',
    'n("0 ~ 3 ~ 5 ~ 7 ~").scale("A1:minor").s("sawtooth").lpf(900).lpq(9).gain(0.8)',
    'n("0@4 ~@12").scale("F#1:phrygian").s("sawtooth").lpf(700).gain(0.7)',
    'n("0@2 ~@2 3@4 ~@4 5@1 ~@3").scale("D2:harmonic:minor").s("square").decay(0.12).gain(0.7)',
    'n("0 2 4 7").scale("C3:dorian").s("triangle").gain(0.7)',
    'n("0@16").scale("A1:double:harmonic:major").s("sawtooth").lpf(800).gain(0.6)',
    's("white").struct("x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~").lpf(sine.range(300, 4000).slow(4)).gain(0.5)',
    's("hh").struct("x x x x x x x x x x x x x x x x").fast(2).gain(0.6)',
    's("rim").struct("x ~ ~ x ~ ~ x ~ ~ ~ x ~ ~ x ~ ~").gain(0.7)',
    's("pink").struct("x ~ x ~ x ~ x ~").lpf(sine.range(400, 8000).slow(8)).gain(0.45)',
    'silence',
    's("sbd").struct("x ~ ~ ~ x ~ ~ ~").gain("1 0.7 0.7 0.7").swingBy(0.18, 4)',
    's("cb").struct("~ ~ x ~ ~ ~ x ~").gain(0.65)',
    'n("0 ~ 0 ~ 0 ~ 0 ~").scale("E1:minor").s("sawtooth").lpf(600).lpq(12).distort(0.2).gain(0.8)',
    's("oh").struct("~ ~ x ~ ~ ~ x ~").gain(0.7)',
    'stack(s("sbd").struct("x ~ ~ ~ x ~ ~ ~"), n("0 ~ 0 ~").scale("A1:minor").s("sawtooth"))',
    's("metal").struct("x ~ ~ ~ x ~ ~ ~").gain(0.5)',
  ];
  const bad = [
    's("sbd"',
    's("sbd").struct("x . . .")',
    "1 + 1",
    "foo()",
    's("sbd").notARealFunction()',
    "const x = 1",
    's("sbd").struct("x").lpf(',
    's("")',
    's("sbd").struct("x").fast(0)',
    'throw new Error("bad")',
  ];
  const validate = await makeValidator();
  let failures = 0;
  for (const code of good) {
    const result = await validate(code);
    if (!result.ok) { failures++; console.error("GOOD REJECTED", JSON.stringify(code), result.error); }
  }
  for (const code of bad) {
    const result = await validate(code);
    if (result.ok) { failures++; console.error("BAD ACCEPTED", JSON.stringify(code)); }
  }
  console.log(JSON.stringify({ good: good.length, bad: bad.length, failures, result: failures ? "FAIL" : "PASS" }));
  process.exit(failures ? 1 : 0);
}

async function main() {
  if (has("--selftest")) return selftest();
  const input = arg("--in");
  const output = arg("--out");
  if (!input || !output) {
    console.error("usage: node train/validate.mjs --in X.jsonl --out Y.jsonl [--field code] [--rejects Z] | --selftest");
    process.exit(2);
  }
  const field = arg("--field", "code");
  const minEvents = Number(arg("--min-events", "1"));
  const rows = readJsonl(input);
  const validate = await makeValidator();
  const cache = new Map();
  const valid = [];
  const rejected = [];
  const annotate = has("--annotate");
  for (const row of rows) {
    const code = row[field];
    const key = String(code ?? "");
    const result = cache.get(key) ?? await validate(code);
    cache.set(key, result);
    const ok = result.ok && result.eventsPerCycle >= minEvents;
    if (annotate) {
      valid.push({
        ...row,
        _valid: ok,
        _events: result.eventsPerCycle,
        _error: ok ? undefined : (result.error ?? "below min events"),
      });
    } else if (ok) valid.push(row);
    if (!ok) rejected.push({ ...row, _error: result.error ?? "below min events" });
  }
  writeJsonl(output, valid);
  const rejectPath = arg("--rejects");
  if (rejectPath) writeJsonl(rejectPath, rejected);
  const rate = rows.length ? (100 * valid.length / rows.length).toFixed(2) : "0.00";
  if (!has("--quiet")) {
    console.log(JSON.stringify({
      in: input, out: output, rows: rows.length, valid: valid.length,
      rejected: rejected.length, valid_rate: Number(rate), cached: rows.length - cache.size,
    }, null, 2));
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
