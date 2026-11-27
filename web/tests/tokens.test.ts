// Proves tokens.css carries exactly the values documented in design/DESIGN.md.
// If either file drifts, this fails loudly (spec section 11: tests that fail
// loudly when behavior changes).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const CSS_PATH = resolve(process.cwd(), "src/styles/tokens.css");

const EXPECTED: Record<string, string> = {
  "--color-background": "#0a0b10",
  "--color-surface": "#12141c",
  "--color-surface-raised": "#1a1d28",
  "--color-outline": "#2a2e3d",
  "--color-on-surface": "#e8eaf2",
  "--color-on-surface-dim": "#8b91a7",
  "--color-primary": "#b6ff3b",
  "--color-group-drums": "#ff2e9a",
  "--color-group-bass": "#b6ff3b",
  "--color-group-synth": "#22e4ff",
  "--color-group-sample": "#ffb020",
  "--color-group-fx": "#9b6bff",
  "--color-group-ai": "#ffffff",
  "--color-warning": "#ffb020",
  "--color-danger": "#ff3b4e",
};

function readToken(name: string): string | undefined {
  const css = readFileSync(CSS_PATH, "utf8");
  const m = css.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, "m"));
  return m?.[1]?.trim();
}

describe("design tokens", () => {
  it("declares every color token with the documented value", () => {
    for (const [name, hex] of Object.entries(EXPECTED)) {
      expect(readToken(name), `${name} should equal ${hex}`).toBe(hex);
    }
  });

  it("declares radius and font tokens", () => {
    expect(readToken("--radius-pad")).toBe("18px");
    expect(readToken("--radius-md")).toBe("14px");
    expect(readToken("--radius-sm")).toBe("8px");
    expect(readToken("--font-display")).toContain("Space Grotesk");
    expect(readToken("--font-label")).toContain("JetBrains Mono");
    expect(readToken("--font-body")).toContain("Inter");
  });
});

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  return 0.2126 * channel(parseInt(clean.slice(0, 2), 16)) +
    0.7152 * channel(parseInt(clean.slice(2, 4), 16)) +
    0.0722 * channel(parseInt(clean.slice(4, 6), 16));
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe("M8 accessibility tokens", () => {
  it("keeps normal text at WCAG AA contrast in dim light", () => {
    const pairs: [string, string, string][] = [
      ["on-surface / background", EXPECTED["--color-on-surface"]!, EXPECTED["--color-background"]!],
      ["on-surface-dim / background", EXPECTED["--color-on-surface-dim"]!, EXPECTED["--color-background"]!],
      ["on-surface-dim / surface", EXPECTED["--color-on-surface-dim"]!, EXPECTED["--color-surface"]!],
      ["primary / background", EXPECTED["--color-primary"]!, EXPECTED["--color-background"]!],
      ["warning / background", EXPECTED["--color-warning"]!, EXPECTED["--color-background"]!],
      ["danger / background", EXPECTED["--color-danger"]!, EXPECTED["--color-background"]!],
      ["drums / background", EXPECTED["--color-group-drums"]!, EXPECTED["--color-background"]!],
      ["synth / background", EXPECTED["--color-group-synth"]!, EXPECTED["--color-background"]!],
      ["sample / background", EXPECTED["--color-group-sample"]!, EXPECTED["--color-background"]!],
      ["fx / background", EXPECTED["--color-group-fx"]!, EXPECTED["--color-background"]!],
    ];
    for (const [name, foreground, background] of pairs) {
      expect(contrast(foreground, background), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps a visible keyboard focus ring and touch-target hardening", () => {
    const css = readFileSync(CSS_PATH, "utf8");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-primary\)/s);
    expect(css).toMatch(/html\[data-touch="true"\][^{]*\{[^}]*min-height:\s*56px/s);
    expect(css).toMatch(/\[data-reduce-motion="true"\][^{]*\.ai-gradient[^{]*\{[^}]*animation:\s*none/s);
  });
});
