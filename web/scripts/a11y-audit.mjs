#!/usr/bin/env node
/**
 * M8 accessibility audit against the production build.
 *
 * Usage:
 *   PLAYWRIGHT_MODULE=/path/to/playwright node web/scripts/a11y-audit.mjs
 *   A11Y_URL=http://127.0.0.1:4173/ ...
 *
 * Checks every rendered screen for 56x56 touch targets, text below 12px,
 * icon-only controls without an accessible name, and a visible focus ring.
 */
import { pathToFileURL } from "node:url";

const modulePath = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const playwright = await import(
  modulePath.startsWith("/") ? pathToFileURL(modulePath).href : modulePath
);
const { chromium } = playwright.default ?? playwright;
const URL = process.env.A11Y_URL ?? "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
});
const context = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(`PAGEERROR ${error.message}`));
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForTimeout(300);

const screens = ["PLAY", "CODE", "LIBRARY", "MIXER", "AI", "SET"];
const violations = [];
async function audit(name) {
  const found = await page.evaluate((label) => {
    const out = [];
    const visible = (el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
    };
    const nameOf = (el) =>
      `${el.getAttribute("aria-label") ?? ""}${el.getAttribute("aria-labelledby") ?? ""}${el.getAttribute("title") ?? ""}${el.textContent ?? ""}`.trim();
    const describe = (el) => `${el.tagName.toLowerCase()} ${el.className}`.slice(0, 120);
    for (const el of document.querySelectorAll(
      'button, select, input:not([type="hidden"]), [role="button"], [role="switch"], [role="slider"]',
    )) {
      if (!visible(el) || el.closest("[aria-hidden='true']")) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 55.5 || box.height < 55.5) {
        out.push({ screen: name, kind: "target", detail: `${describe(el)} ${box.width.toFixed(1)}x${box.height.toFixed(1)}` });
      }
      if (!nameOf(el) && (el.tagName === "BUTTON" || el.getAttribute("role"))) {
        out.push({ screen: name, kind: "name", detail: describe(el) });
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      const parent = node.parentElement;
      if (!text || !parent || !visible(parent)) continue;
      const size = Number.parseFloat(getComputedStyle(parent).fontSize);
      if (size < 11.5) {
        const key = `${describe(parent)}@${size}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ screen: name, kind: "text", detail: `${key} "${text.slice(0, 30)}"` });
        }
      }
    }
    return out;
  }, name);
  violations.push(...found);
}

for (const screenName of screens) {
  await page.getByRole("button", { name: screenName, exact: true }).click();
  await page.waitForTimeout(200);
  await audit(screenName);
  if (screenName === "CODE") {
    const visual = page.getByRole("button", { name: "VISUAL", exact: true });
    if (await visual.count()) {
      await visual.click();
      await page.waitForTimeout(300);
      await audit("CODE/VISUAL");
    }
  }
  if (screenName === "AI") {
    for (const mode of ["AUTO", "TRANSCRIBE", "PROMPT"]) {
      await page.getByRole("tab", { name: mode, exact: true }).click();
      await page.waitForTimeout(200);
      await audit(`AI/${mode}`);
    }
  }
}

await page.getByRole("button", { name: "SET", exact: true }).click();
await page.getByRole("switch", { name: "Reduce motion" }).click();
await page.getByRole("button", { name: "AI", exact: true }).click();
const reduceMotion = await page.evaluate(() => {
  const gradient = document.querySelector(".ai-gradient");
  return gradient ? getComputedStyle(gradient).animationName : "missing";
});

await page.keyboard.press("Tab");
const focus = await page.evaluate(() => {
  const el = document.activeElement;
  if (!el) return { ok: false, detail: "no active element" };
  const style = getComputedStyle(el);
  return {
    ok: style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2,
    detail: `${el.tagName} ${style.outlineStyle} ${style.outlineWidth}`,
  };
});

const summary = {
  url: URL,
  touchMode: await page.evaluate(() => document.documentElement.dataset.touch),
  violations,
  reduceMotion,
  focus,
  errors,
};
console.log(JSON.stringify(summary, null, 2));
await browser.close();
process.exit(violations.length || reduceMotion !== "none" || !focus.ok || errors.length ? 1 : 0);
