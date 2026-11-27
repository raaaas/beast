import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NETWORK_RE, flattenSnippets } from "../scripts/snippet-source.mjs";

const SOURCE = resolve(process.cwd(), "../vendor/strudel-snippets/strudel-snippets.json");
const SIDECAR = resolve(process.cwd(), "src/lib/snippetSidecar.gen.json");

function tree() {
  return JSON.parse(readFileSync(SOURCE, "utf8")).snippets as Record<string, unknown>;
}

function rows() {
  const raw: { name: string; path: string[]; text: string }[] = [];
  for (const [category, node] of Object.entries(tree())) flattenSnippets(node, [category], raw);
  return raw;
}

describe("snippet sidecar generator", () => {
  it("finds all 113 snippets and the network-dependent names", () => {
    const snippets = rows();
    expect(snippets).toHaveLength(113);
    const offlineUnsafe = snippets
      .filter((snippet) => NETWORK_RE.test(snippet.text))
      .map((snippet) => snippet.name)
      .sort();
    expect(offlineUnsafe).toEqual(
      ["Breakbeat", "Breakbeat Slice", "Chop Sample", "Custom URL", "GitHub Samples", "Loop At", "Shabda Search", "Slice Pattern"].sort(),
    );
    for (const snippet of snippets) {
      expect(snippet.path.at(-1)).toBe(snippet.name);
    }
  });

  it("committed sidecar has stable counts and marks every network snippet disabled", () => {
    const sidecar = JSON.parse(readFileSync(SIDECAR, "utf8")) as {
      name: string;
      offlineSafe: boolean;
      valid: boolean;
    }[];
    expect(sidecar).toHaveLength(113);
    expect(sidecar.filter((snippet) => snippet.offlineSafe)).toHaveLength(105);
    expect(sidecar.filter((snippet) => snippet.valid)).toHaveLength(99);
    const network = sidecar.filter((snippet) => !snippet.offlineSafe);
    expect(network).toHaveLength(8);
    expect(network.every((snippet) => snippet.valid === false)).toBe(true);
    const categories = new Set(
      (JSON.parse(readFileSync(SIDECAR, "utf8")) as { path: string[] }[]).map((snippet) =>
        snippet.path.slice(0, -1).join(" / "),
      ),
    );
    expect(categories.size).toBe(32);
  });
});
