import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseGrid, printGrid, type GridDoc } from "../src/lib/grid";
import { gridToPadCodes } from "../src/lib/gridToStrudel";
import { validateCode } from "../src/engine/validator";

interface Vector {
  name: string;
  grid_text: string;
  expected_json: GridDoc;
}

const vectors = JSON.parse(
  readFileSync(resolve(process.cwd(), "../testdata/grid-vectors.json"), "utf8"),
) as Vector[];

describe("BEAST-GRID v1", () => {
  it("parses the shared vectors and round-trips parse(print(x)) == x", () => {
    expect(vectors.length).toBeGreaterThanOrEqual(4);
    for (const vector of vectors) {
      const parsed = parseGrid(vector.grid_text);
      expect(parsed, vector.name).toEqual(vector.expected_json);
      expect(parseGrid(printGrid(parsed)), `${vector.name} round-trip`).toEqual(parsed);
    }
  });

  it("prints canonical lane order and repeated bars", () => {
    const doc = parseGrid(vectors[1]!.grid_text);
    expect(printGrid(doc)).toBe(
      "#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nK: x...x...x...x...\nS: ....x.......x...\nbar 2 = bar 1\n",
    );
  });

  it("rejects malformed grids with line numbers", () => {
    const bad = [
      ["#NOPE", /expected '#BEAST-GRID/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nK: x...x...x...x....\n", /too many|steps/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nQ: x...\n", /unexpected line/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nB: --a1\n", /hold/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 2 = bar 1\n", /unknown bar/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nK: x...\nK: ....\n", /duplicate lane/],
      ["#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nB: z9\n", /bad note/],
    ] as const;
    for (const [text, error] of bad) expect(() => parseGrid(text)).toThrow(error);
  });

  it("converts every vector to valid Strudel pad code", async () => {
    for (const vector of vectors) {
      const codes = gridToPadCodes(parseGrid(vector.grid_text));
      expect(codes.length, vector.name).toBeGreaterThan(0);
      for (const entry of codes) {
        const result = await validateCode(entry.code);
        expect(result.ok, `${vector.name}/${entry.kind}: ${result.error ?? ""}`).toBe(true);
        expect(result.eventsPerCycle, `${vector.name}/${entry.kind}`).toBeGreaterThan(0);
      }
    }
  });
});
