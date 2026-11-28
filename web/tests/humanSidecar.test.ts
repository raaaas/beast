import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCode } from "../src/engine/validator";
import {
  DRUM_CATEGORIES,
  HUMAN_DRUMS,
  HUMAN_SONGS,
  PATTERN_COLLECTIONS,
  categoriesFor,
  loadText,
  patternsFor,
  stripVoicingsPreamble,
  type HumanPatternRecord,
} from "../src/lib/patternLibrary";

const SIDECAR = resolve(process.cwd(), "src/lib/humanSidecar.gen.json");

function sidecar(): HumanPatternRecord[] {
  return JSON.parse(readFileSync(SIDECAR, "utf8")) as HumanPatternRecord[];
}

describe("human sidecar generator", () => {
  it("contains all 492 validated drum patterns and the real song counts", () => {
    const rows = sidecar();
    const drums = rows.filter((row) => row.kind === "drum");
    const songs = rows.filter((row) => row.kind === "song");
    expect(drums).toHaveLength(492);
    expect(drums.every((row) => row.valid && row.offlineSafe)).toBe(true);
    expect(drums.every((row) => (row.eventsPerCycle ?? 0) >= 1)).toBe(true);
    expect(new Set(drums.map((row) => row.category)).size).toBe(145);
    expect(songs).toHaveLength(91);
    expect(songs.filter((row) => row.valid)).toHaveLength(70);
    expect(songs.filter((row) => row.offlineSafe)).toHaveLength(85);
    expect(songs.filter((row) => !row.offlineSafe)).toHaveLength(6);
  });

  it("marks network songs offline-unsafe and keeps failures with reasons", () => {
    const rows = sidecar();
    const blackbird = rows.find((row) => row.name === "blackbird");
    expect(blackbird).toMatchObject({ offlineSafe: false, valid: false });
    expect(blackbird?.error).toContain("needs external samples");
    const failing = rows.find((row) => row.kind === "song" && !row.valid && row.offlineSafe);
    expect(failing?.error).toBeTruthy();
    expect(failing?.text).toBeTruthy();
  });

  it("validates a full multi-part song through the app evaluator", async () => {
    const song = HUMAN_SONGS.find((row) => row.name === "acertainbuzz");
    expect(song?.valid).toBe(true);
    const result = await validateCode(stripVoicingsPreamble(song!.text));
    expect(result.ok, result.error).toBe(true);
    expect(result.eventsPerCycle).toBeGreaterThan(0);
  });

  it("strips the voicings preamble for song loading but keeps full sidecar text", () => {
    const song = HUMAN_SONGS.find((row) => row.name === "ameliewaltz");
    expect(song?.valid).toBe(true);
    expect(song?.text).toContain("setDefaultVoicings('legacy')");
    expect(stripVoicingsPreamble(song!.text)).not.toContain("setDefaultVoicings(");
    expect(loadText(patternsFor("songs").find((row) => row.name === "ameliewaltz")!)).not.toContain(
      "setDefaultVoicings(",
    );
  });
});

describe("pattern collection metadata", () => {
  it("exposes snippets, human drums and songs with their counts", () => {
    expect(PATTERN_COLLECTIONS.map((collection) => collection.id)).toEqual([
      "snippets",
      "drums",
      "songs",
    ]);
    expect(patternsFor("snippets")).toHaveLength(113);
    expect(patternsFor("drums")).toHaveLength(492);
    expect(patternsFor("songs")).toHaveLength(91);
    expect(HUMAN_DRUMS).toHaveLength(492);
    expect(HUMAN_SONGS).toHaveLength(91);
    expect(DRUM_CATEGORIES).toContain("Amen");
    expect(DRUM_CATEGORIES).toContain("Funk");
    expect(categoriesFor("songs")).toEqual([]);
    expect(categoriesFor("drums").length).toBe(145);
  });

  it("keeps drum rows valid with events and song rows full-text", () => {
    const amen = patternsFor("drums").find((row) => row.name === "Amen");
    expect(amen).toMatchObject({ kind: "drum", category: "Amen", valid: true });
    expect(amen?.eventsPerCycle).toBeGreaterThan(0);
    expect(amen?.text).toContain('stack(s("sbd")');
    const song = patternsFor("songs").find((row) => row.name === "acertainbuzz");
    expect(song?.kind).toBe("song");
    expect(song?.text.split("\n").length).toBeGreaterThan(3);
  });
});
