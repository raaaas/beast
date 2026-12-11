import { describe, expect, it } from "vitest";
import { SYNTH_SPECS, buildSynthBank } from "../synth";
import { CATEGORIES, getLibrary, getSample, registerPackSample, resolveBuffer } from "../library";
import type { LPCategory } from "../types";

const EXPECTED_COUNTS: Record<LPCategory, number> = {
  kicks: 7,
  snares: 7,
  hats: 7,
  perc: 7,
  bass: 7,
  melodic: 7,
  fx: 6,
  vox: 4,
  loops: 18,
  user: 0,
};

describe("synth bank completeness", () => {
  it("has 70 generators including Solar Horizon stem loops", () => {
    expect(SYNTH_SPECS).toHaveLength(70);
  });

  it("covers every category with the planned counts", () => {
    const seen = new Map<LPCategory, number>();
    for (const spec of SYNTH_SPECS) seen.set(spec.category, (seen.get(spec.category) ?? 0) + 1);
    for (const [cat, count] of Object.entries(EXPECTED_COUNTS)) {
      expect(seen.get(cat as LPCategory) ?? 0).toBe(count);
    }
  });

  it("has unique ids, uppercase short names, and a render fn per spec", () => {
    const ids = new Set<string>();
    for (const spec of SYNTH_SPECS) {
      expect(ids.has(spec.id)).toBe(false);
      ids.add(spec.id);
      expect(spec.name).toBe(spec.name.toUpperCase());
      expect(spec.name.length).toBeLessThanOrEqual(10);
      expect(typeof spec.render).toBe("function");
      expect(spec.seconds).toBeGreaterThanOrEqual(0);
      expect(spec.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("renders the bank (or stays silent when OfflineAudioContext is missing)", async () => {
    const bank = await buildSynthBank(140);
    if (typeof OfflineAudioContext === "undefined") {
      expect(bank.size).toBe(0); // node/jsdom: no audio — must not throw
    } else {
      expect(bank.size).toBe(70);
    }
  });
});

describe("library", () => {
  it("lists every synth spec with source synth and matching synthId", () => {
    const lib = getLibrary();
    expect(lib).toHaveLength(SYNTH_SPECS.length);
    for (const def of lib) {
      expect(def.source).toBe("synth");
      expect(def.synthId).toBe(def.id);
    }
    expect(getSample("kickSub")?.category).toBe("kicks");
    expect(getSample("voxOo")?.name).toBe("PSY CHANT");
    expect(getSample("shKick")?.category).toBe("loops");
    expect(getSample("shBassDrop")?.name).toBe("SH BASS");
  });

  it("exposes all nine categories", () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      "kicks",
      "snares",
      "hats",
      "perc",
      "bass",
      "melodic",
      "fx",
      "vox",
      "loops",
    ]);
  });

  it("resolves registered pack samples and reports misses as null", () => {
    const fake = { duration: 1.5 } as unknown as AudioBuffer;
    const def = {
      id: "pack-test-tone",
      name: "PACK TONE",
      category: "fx" as const,
      duration: 1.5,
      color: "#fb923c",
      source: "pack" as const,
      sampleRef: "packs/x/tone.wav",
    };
    expect(resolveBuffer(def)).toBeNull();
    registerPackSample(def, fake);
    expect(getSample("pack-test-tone")?.source).toBe("pack");
    expect(resolveBuffer(def)).toBe(fake);
  });
});
