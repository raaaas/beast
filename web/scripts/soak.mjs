#!/usr/bin/env node
/**
 * M8 headless soak. Configurable with --soak-minutes (default 5).
 *
 *   PLAYWRIGHT_MODULE=/path/to/playwright node web/scripts/soak.mjs --soak-minutes 5
 *
 * Random pad starts/stops, AUTO-mock changes, mixer drags, PANIC roughly every
 * 50 actions. Fails on console errors, external requests, a music drop, or an
 * autosave that never advances.
 */
import { pathToFileURL } from "node:url";

const modulePath = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const playwright = await import(
  modulePath.startsWith("/") ? pathToFileURL(modulePath).href : modulePath
);
const { chromium } = playwright.default ?? playwright;

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? Number(process.argv[index + 1]) : fallback;
}
const minutes = Math.max(0.1, arg("--soak-minutes", 5));
const pageUrl = process.env.SOAK_URL ?? "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: [
    "--no-sandbox",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio",
    "--enable-precise-memory-info",
  ],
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
await page.goto(pageUrl, { waitUntil: "networkidle" });

async function tab(name) {
  await page.getByRole("button", { name, exact: true }).click();
}
async function startAuto() {
  await tab("AI");
  await page.getByRole("tab", { name: "AUTO", exact: true }).click();
  const start = page.getByRole("button", { name: "START AUTO" });
  if (await start.count()) await start.click();
  await tab("PLAY");
}
async function autoAccepted() {
  const text = await page.evaluate(() => document.body.textContent ?? "");
  return Number(/ACCEPTED\s+(\d+)/.exec(text)?.[1] ?? 0);
}
async function autosaveStamp() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("beast");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!db.objectStoreNames.contains("autosave")) return 0;
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction("autosave", "readonly").objectStore("autosave").get("autosave");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return value?.savedAt ?? 0;
  });
}

await page.locator('.play-pad[data-state="idle"]:not([aria-label*="locked"])').first().click();
await page.waitForSelector('.play-pad[data-state="playing"]', { timeout: 10000 });
await startAuto();

const startedAt = Date.now();
const duration = minutes * 60 * 1000;
const heapStart = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
const autoStart = await autoAccepted();
let iterations = 0;
let taps = 0;
let stops = 0;
let mixer = 0;
let panics = 0;
let lastPanic = 0;
let continuitySamples = 0;
let continuityOk = 0;
let lastAutosave = await autosaveStamp();
let autosaveWrites = 0;
let heapMax = heapStart;

while (Date.now() - startedAt < duration) {
  iterations++;
  if (iterations % 8 === 0) {
    await tab("MIXER");
    const input = page.locator('input[aria-label$=" gain"]').nth(iterations % 8);
    await input.evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("blur", { bubbles: true }));
    }, 55 + (iterations % 40));
    mixer++;
    await tab("PLAY");
  }

  const playing = page.locator('.play-pad[data-state="playing"]');
  if ((await playing.count()) > 2 && iterations % 3 === 0) {
    await playing.first().click();
    stops++;
  }
  const idle = page.locator('.play-pad[data-state="idle"]:not([aria-label*="locked"])');
  if (await idle.count()) {
    await idle.nth(iterations % Math.min(4, await idle.count())).click();
    taps++;
  }

  await page.waitForTimeout(350);
  const now = Date.now();
  if (now - lastPanic > 3000) {
    const count = await playing.count();
    continuitySamples++;
    if (count > 0) continuityOk++;
  }

  if ((taps + stops + mixer) % 50 === 0 && taps + stops + mixer > 0) {
    await page.getByRole("button", { name: /Panic/ }).click();
    panics++;
    lastPanic = Date.now();
    await page.waitForTimeout(2200);
    await startAuto();
  }

  if (iterations % 6 === 0) {
    const stamp = await autosaveStamp();
    if (stamp > lastAutosave) autosaveWrites++;
    lastAutosave = Math.max(lastAutosave, stamp);
    const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
    heapMax = Math.max(heapMax, heap);
  }
}

const heapEnd = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
const autoEnd = await autoAccepted();
const summary = {
  minutes,
  iterations,
  taps,
  stops,
  mixerDrags: mixer,
  panics,
  autoAccepted: autoEnd - autoStart,
  continuity: { samples: continuitySamples, ok: continuityOk, rate: continuitySamples ? continuityOk / continuitySamples : 0 },
  autosave: { lastStamp: lastAutosave, writesObserved: autosaveWrites },
  heap: { start: heapStart, end: heapEnd, max: heapMax, growth: heapEnd - heapStart },
  external,
  errors,
};
summary.ok =
  external.length === 0 &&
  errors.length === 0 &&
  summary.continuity.rate >= 0.98 &&
  summary.autoAccepted > 0 &&
  autosaveWrites > 0 &&
  (heapStart === 0 || heapEnd - heapStart < 250 * 1024 * 1024);
console.log(JSON.stringify(summary, null, 2));
await browser.close();
process.exit(summary.ok ? 0 : 1);
