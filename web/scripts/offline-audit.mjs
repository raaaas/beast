#!/usr/bin/env node
/**
 * M8 offline/airplane-mode proxy against the production build.
 *
 * Blocks every request whose host is not the local preview server, runs the
 * full flow (play, edit, mixer, AI mock, library import, save, reload), and
 * fails on any external request or console error.
 *
 *   PLAYWRIGHT_MODULE=/path/to/playwright node web/scripts/offline-audit.mjs
 */
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const playwright = await import(
  modulePath.startsWith("/") ? pathToFileURL(modulePath).href : modulePath
);
const { chromium } = playwright.default ?? playwright;
const PAGE_URL = process.env.OFFLINE_URL ?? "http://127.0.0.1:4173/";

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  const encoder = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const path = encoder.encode(name);
    const data = typeof value === "string" ? encoder.encode(value) : value;
    const crc = crc32(data);
    const local = new Uint8Array(30 + path.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, path.length, true);
    local.set(path, 30);
    local.set(data, 30 + path.length);
    locals.push(local);
    const central = new Uint8Array(46 + path.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, path.length, true);
    cv.setUint32(42, offset, true);
    central.set(path, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function wav(seconds = 0.25) {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const out = new Uint8Array(44 + samples * 2);
  const view = new DataView(out.buffer);
  const ascii = (offset, text) => [...text].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.round(Math.sin((i / rate) * 440 * Math.PI * 2) * 500), true);
  return out;
}

const fixture = zip([
  ["pack.json", JSON.stringify({
    format: 1, id: "offline-fixture", slug: "offlinefixture", title: "Offline Fixture",
    artist: "BEAST", bpm: 128, key: "Am", bars: 4, duration_s: 0.25,
    sections: [{ label: "drop", start_bar: 1, end_bar: 4, energy: 0.8 }],
    stems: ["drums"], warnings: [],
    loops: [{ file: "loops/offlinefixture_drums_drop_4bars.wav", stem: "drums", section: "drop", bars: 4 }],
  })],
  ["pads.json", JSON.stringify([{
    id: "offlinefixture_drums_drop_4bars", col: 0, row: 0, label: "DRUM 4B", group: "drums",
    kind: "sample", code: 's("offlinefixture_drums_drop_4bars").loopAt(4)', mode: "loop",
    quantize: "cycle", locked: false, aiTouched: false, sampleRef: "offlinefixture_drums_drop_4bars",
    source: "code",
  }])],
  ["grid.txt", "#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nK: x...x...x...x...\nS: ....x.......x...\n"],
  ["loops/offlinefixture_drums_drop_4bars.wav", wav()],
]);
const fixturePath = join(tmpdir(), "beast-offline-fixture.beastpack.zip");
writeFileSync(fixturePath, fixture);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
});
const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
const external = [];
const errors = [];
await context.route("**/*", (route) => {
  const url = new globalThis.URL(route.request().url());
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.continue();
  external.push(url.href);
  return route.abort();
});
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(`PAGEERROR ${error.message}`));
await page.goto(PAGE_URL, { waitUntil: "networkidle" });

await page.getByRole("button", { name: "OFFBEAT, drums, idle" }).click();
await page.waitForSelector('.play-pad[data-state="playing"]', { timeout: 10000 });
const playingBeforeReload = await page.locator('.play-pad[data-state="playing"]').count();

await page.getByRole("button", { name: "MIXER", exact: true }).click();
await page.locator('input[aria-label="drums gain"]').evaluate((el) => {
  el.value = "70";
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

await page.getByRole("button", { name: "AI", exact: true }).click();
await page.getByLabel("AI prompt").fill("make it darker");
await page.getByRole("button", { name: "SEND" }).click();
await page.getByRole("button", { name: "ACCEPT" }).first().click({ timeout: 10000 });

await page.getByRole("button", { name: "LIBRARY", exact: true }).click();
await page.getByLabel("Import beastpack").setInputFiles(fixturePath);
await page.getByRole("heading", { name: "Offline Fixture" }).waitFor({ timeout: 10000 });
await page.getByRole("button", { name: "GENERATE PADS" }).click();
await page.waitForTimeout(500);

await page.getByRole("button", { name: "SET", exact: true }).click();
await page.getByLabel("Save name").fill("OFFLINE SET");
await page.getByRole("button", { name: "SAVE PROJECT" }).click();
await page.getByText("OFFLINE SET", { exact: true }).waitFor({ timeout: 5000 });

await page.reload({ waitUntil: "networkidle" });
await page.getByRole("button", { name: /DRUM 4B/ }).waitFor({ timeout: 10000 });

const summary = {
  url: PAGE_URL,
  external,
  errors,
  fixturePath,
  playingBeforeReload,
  recoveredPads: await page.getByRole("button", { name: /DRUM 4B/ }).count(),
};
console.log(JSON.stringify(summary, null, 2));
await browser.close();
process.exit(external.length || errors.length ? 1 : 0);
