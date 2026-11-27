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
