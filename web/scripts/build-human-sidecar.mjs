#!/usr/bin/env node
/**
 * Build web/src/lib/humanSidecar.gen.json from the vendored human collections.
 *
 * - vendor/human-patterns/drum-patterns.json: 492 pre-transpiled one-expression
 *   drum patterns. Validate each with the real Strudel bundle in jsdom.
 * - vendor/human-patterns/songs/*.js: full multi-part songs. Strip the
 *   setDefaultVoicings preamble and visualizer calls only for offline validation;
 *   the sidecar keeps the full text so the editor loads the real song.
 *
 * Run from the repo root or web/: node web/scripts/build-human-sidecar.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NETWORK_RE } from "./snippet-source.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, "..");
const ROOT = resolve(WEB, "..");
const DRUMS_SOURCE = join(ROOT, "vendor", "human-patterns", "drum-patterns.json");
const SONGS_DIR = join(ROOT, "vendor", "human-patterns", "songs");
const OUTPUT = join(WEB, "src", "lib", "humanSidecar.gen.json");
const DRUM_TIMEOUT_MS = 500;
const SONG_TIMEOUT_MS = 3000;
const SONG_NETWORK = /samples\s*\(|https?:\/\//i;
const VISUALIZER = /\.(?:_?piano|_?pianoroll|_?scope|tscope|ribbon)\s*\((?:[^()]|\([^()]*\))*\)/g;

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

function timeout(promise, ms) {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`validation timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolvePromise(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/** Category = leading letters before the first digit, e.g. Funk10a -> Funk. */
export function drumCategory(name) {
  return name.match(/^[A-Za-z]+/)?.[0] ?? "Other";
}

export function stripVoicingsPreamble(text) {
  return text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("setDefaultVoicings("))
    .join("\n");
}

function validationText(text) {
  return stripVoicingsPreamble(text).replace(VISUALIZER, "");
}

async function main() {
  const drums = JSON.parse(readFileSync(DRUMS_SOURCE, "utf8"));
  const songs = readdirSync(SONGS_DIR)
    .filter((file) => file.endsWith(".js"))
    .sort()
    .map((file) => ({
      id: `hum-song-${file.replace(/\.js$/, "")}`,
      name: file.replace(/\.js$/, ""),
      text: readFileSync(join(SONGS_DIR, file), "utf8"),
      kind: "song",
      collection: "songs",
      category: "Songs",
    }));

  const strudel = await loadStrudel();
  strudel.miniAllStrings();
  await strudel.evalScope(strudel);
  try {
    const { output } = strudel.transpiler('s("bd")', {});
    await new Function(`"use strict"; return (async () => { ${output} })();`)();
  } catch {
    // Best effort warm-up; each row reports its own error.
  }

  async function evaluate(text, ms) {
    return timeout(
      (async () => {
        const collected = [];
        strudel.Pattern.prototype.p = function register() {
          collected.push(this);
          return this;
        };
        strudel.Pattern.prototype.q = function ignore() {
          return this;
        };
        const { output } = strudel.transpiler(validationText(text), {});
        const returned = await new Function(
          "setcps", "setcpm", "setbpm", "setCps", "all", "hush",
          `"use strict"; return (async () => { ${output} })();`,
        )(() => {}, () => {}, () => {}, () => {}, () => {}, () => {});
        const patterns = collected.length > 0
          ? collected
          : strudel.isPattern(returned) ? [returned] : [];
        if (patterns.length === 0) return { ok: false, error: "code did not produce a pattern" };
        const onsets = patterns.reduce(
          (sum, pattern) => sum + pattern.queryArc(0, 2).filter((hap) => hap.hasOnset()).length / 2,
          0,
        );
        if (onsets < 1) return { ok: false, error: "pattern has no events" };
        return { ok: true, eventsPerCycle: onsets };
      })(),
      ms,
    );
  }

  const rows = [];
  const failures = [];
  let drumsValid = 0;
  let songsValid = 0;
  let songsOfflineUnsafe = 0;

  for (const pattern of drums) {
    const offline = !NETWORK_RE.test(pattern.code);
    let result;
    if (!offline) result = { ok: false, error: "needs external samples" };
    else {
      try {
        result = await evaluate(pattern.code, DRUM_TIMEOUT_MS);
      } catch (error) {
        result = { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }
    if (result.ok) drumsValid++;
    else failures.push({ name: pattern.name, kind: "drum", error: result.error });
    rows.push({
      id: pattern.id,
      name: pattern.name,
      text: pattern.code,
      kind: "drum",
      collection: "drums",
      category: drumCategory(pattern.name),
      group: pattern.group,
      bpm: pattern.bpm,
      key: pattern.key,
      genre: pattern.genre,
      offlineSafe: offline,
      valid: result.ok,
      ...(result.ok ? { eventsPerCycle: result.eventsPerCycle } : { error: result.error }),
    });
  }

  for (const song of songs) {
    const offline = !SONG_NETWORK.test(song.text);
    let result;
    if (!offline) {
      songsOfflineUnsafe++;
      result = { ok: false, error: "needs external samples" };
    } else {
      try {
        result = await evaluate(song.text, SONG_TIMEOUT_MS);
      } catch (error) {
        result = { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }
    if (result.ok) songsValid++;
    else failures.push({ name: song.name, kind: "song", error: result.error });
    rows.push({
      ...song,
      offlineSafe: offline,
      valid: result.ok,
      ...(result.ok ? { eventsPerCycle: result.eventsPerCycle } : { error: result.error }),
    });
  }

  writeFileSync(OUTPUT, `${JSON.stringify(rows, null, 2)}\n`);
  console.log(JSON.stringify({
    drums: { total: drums.length, valid: drumsValid, invalid: drums.length - drumsValid },
    songs: {
      total: songs.length,
      valid: songsValid,
      invalid: songs.length - songsValid,
      offlineUnsafe: songsOfflineUnsafe,
    },
    output: OUTPUT,
    failures,
  }, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
