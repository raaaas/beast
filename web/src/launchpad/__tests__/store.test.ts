import { afterEach, describe, expect, it } from "vitest";
import { defaultLayout, loadLayout, saveLayout } from "../store";

const KEY = "beast.launchpad.v1";

afterEach(() => {
  localStorage.removeItem(KEY);
});

describe("defaultLayout", () => {
  it("is a valid 64-pad layout at 124 bpm", () => {
    const layout = defaultLayout();
    expect(layout.version).toBe(1);
    expect(layout.bpm).toBe(124);
    expect(layout.pads).toHaveLength(64);
    layout.pads.forEach((pad, i) => {
      expect(pad.id).toBe(`p${i}`);
      expect(pad.index).toBe(i);
      expect(pad.label.length).toBeLessThanOrEqual(10);
      expect(pad.label).toBe(pad.label.toUpperCase());
    });
  });

  it("makes music immediately: rows are pre-filled", () => {
    const pads = defaultLayout().pads;
    // row 0 kicks
    expect(pads[0]?.sampleId).toBe("kickSub");
    // row 3 mixes perc + bass
    expect(pads[24]?.sampleId).toBe("tomLow");
    expect(pads[28]?.sampleId).toBe("bassSubC2");
    // row 4 melodic one-shots
    expect(pads[32]?.mode).toBe("oneshot");
    expect(pads[32]?.sampleId).toBe("melMinor");
    // row 5 vox + fx
    expect(pads[40]?.sampleId).toBe("voxAh");
    // row 6 loops, bar-quantized
    expect(pads[48]?.mode).toBe("loop");
    expect(pads[48]?.quantize).toBe("bar");
    expect(pads[48]?.sampleId).toBe("loop4x4");
    // row 7 empty for the user
    for (let i = 56; i < 64; i++) expect(pads[i]?.sampleId).toBeNull();
  });

  it("uses modest send levels and sane gains", () => {
    for (const pad of defaultLayout().pads) {
      expect(pad.gain).toBeGreaterThan(0);
      expect(pad.reverb).toBeLessThanOrEqual(0.2);
      expect(pad.delay).toBeLessThanOrEqual(0.2);
      expect(pad.cutoff).toBe(1);
    }
  });
});

describe("saveLayout / loadLayout roundtrip", () => {
  it("persists and restores a layout", () => {
    const layout = defaultLayout();
    layout.pads[9]!.label = "MY SNARE";
    layout.pads[9]!.gain = 1.2;
    layout.bpm = 132;
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.bpm).toBe(132);
    expect(loaded.pads[9]?.label).toBe("MY SNARE");
    expect(loaded.pads[9]?.gain).toBe(1.2);
    expect(loaded.pads).toHaveLength(64);
  });

  it("falls back to defaultLayout when storage is empty", () => {
    expect(loadLayout()).toEqual(defaultLayout());
  });

  it("falls back to defaultLayout on corrupt JSON", () => {
    localStorage.setItem(KEY, "{not json!!");
    expect(loadLayout()).toEqual(defaultLayout());
  });

  it("falls back to defaultLayout on unknown version or wrong pad count", () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 9, bpm: 120, pads: [] }));
    expect(loadLayout()).toEqual(defaultLayout());
    localStorage.setItem(KEY, JSON.stringify({ version: 1, bpm: 120, pads: defaultLayout().pads.slice(0, 10) }));
    expect(loadLayout()).toEqual(defaultLayout());
  });

  it("salvages sane values from partially corrupt pads", () => {
    const layout = defaultLayout();
    (layout.pads as unknown[]) = layout.pads.map((p, i) => (i === 3 ? 42 : p));
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.pads).toHaveLength(64);
    // the corrupt pad degrades to an empty pad instead of breaking the app
    expect(loaded.pads[3]?.sampleId).toBeNull();
    // its neighbors survive
    expect(loaded.pads[2]?.sampleId).toBe("kick808");
  });

  it("clamps out-of-range numbers", () => {
    const layout = defaultLayout();
    layout.pads[0]!.gain = 9;
    layout.pads[0]!.pitch = -99;
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.pads[0]?.gain).toBe(1.5);
    expect(loaded.pads[0]?.pitch).toBe(-12);
  });
});
