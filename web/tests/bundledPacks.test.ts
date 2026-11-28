import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_PACKS } from "../src/lib/bundledPacks.gen";

describe("bundled packs module", () => {
  it("lists the six Drum Abuse packs plus the starter", () => {
    expect(BUNDLED_PACKS).toHaveLength(7);
    expect(BUNDLED_PACKS[0]?.slug).toBe("starter");
    expect(BUNDLED_PACKS.map((pack) => pack.short)).toEqual([
      "STARTER",
      "FX",
      "HATS",
      "KICKS",
      "PERC",
      "SNARES",
      "TOMS",
    ]);
    expect(BUNDLED_PACKS.find((pack) => pack.short === "HATS")).toMatchObject({ loops: 300 });
    expect(BUNDLED_PACKS.reduce((sum, pack) => sum + pack.loops, 0)).toBe(1211);
  });

  it("points at committed files with unique names", () => {
    const files = BUNDLED_PACKS.map((pack) => pack.file);
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) {
      expect(existsSync(resolve(process.cwd(), "public", "packs", file))).toBe(true);
    }
  });
});
