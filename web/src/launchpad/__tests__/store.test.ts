import { afterEach, describe, expect, it } from "vitest";
import { defaultLayout, loadLayout, saveLayout } from "../store";

const KEY = "beast.launchpad.v2";

afterEach(() => {
  localStorage.removeItem(KEY);
});

describe("defaultLayout", () => {
  it("is a valid 64-pad layout at 140 bpm", () => {
    const layout = defaultLayout();
    expect(layout.version).toBe(1);
    expect(layout.bpm).toBe(140);
    expect(layout.pads).toHaveLength(64);
    layout.pads.forEach((pad, i) => {
      expect(pad.id).toBe(`p${i}`);
      expect(pad.index).toBe(i);
      expect(pad.label.length).toBeLessThanOrEqual(10);
      expect(pad.label).toBe(pad.label.toUpperCase());
    });
  });

  it("makes music immediately: Solar Horizon stems and club pads are pre-filled", () => {
    const pads = defaultLayout().pads;
    // row 0 Solar Horizon intro/build instant phase-locked loops
    expect(pads[0]?.sampleId).toBe("shAtmosPad");
    expect(pads[0]?.mode).toBe("loop");
    expect(pads[0]?.quantize).toBe("off");
    // row 1 Solar Horizon drop/climax instant phase-locked loops
    expect(pads[8]?.sampleId).toBe("shKick");
    expect(pads[10]?.sampleId).toBe("shBassDrop");
    expect(pads[12]?.sampleId).toBe("shFmLead");
    expect(pads[14]?.sampleId).toBe("shGateArp");
    expect(pads[8]?.mode).toBe("loop");
    expect(pads[8]?.quantize).toBe("off");
    // row 2 club groove loops (instant phase-locked)
    expect(pads[16]?.mode).toBe("loop");
    expect(pads[16]?.quantize).toBe("off");
    expect(pads[18]?.sampleId).toBe("loop4x4");
    // row 3 kicks & snares one-shots
    expect(pads[24]?.mode).toBe("oneshot");
    expect(pads[24]?.sampleId).toBe("kickClick");
    // row 5 bass hits
    expect(pads[40]?.sampleId).toBe("bassSubC2");
    // row 6 melodic stabs & vox
    expect(pads[48]?.sampleId).toBe("melMajor");
    // row 7 fx & risers
    expect(pads[56]?.sampleId).toBe("fxSweepUp");
  });

  it("uses modest send levels and sane gains", () => {
    for (const pad of defaultLayout().pads) {
      expect(pad.gain).toBeGreaterThan(0);
      expect(pad.reverb).toBeLessThanOrEqual(0.2);
      expect(pad.delay).toBeLessThanOrEqual(0.2);
      expect(pad.cutoff).toBe(1);
    }
  });

  it("defaults the new pad/master fields (pan centered, lp, no decay, no gate)", () => {
    for (const pad of defaultLayout().pads) {
      expect(pad.pan).toBe(0);
      expect(pad.filterType).toBe("lp");
      expect(pad.decay).toBe(0);
    }
    expect(defaultLayout().masterFx.pan).toBe(0);
    expect(defaultLayout().masterFx.gate).toBe(false);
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
    expect(loaded.pads[2]?.sampleId).toBe("shSubPulse");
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

  it("persists and restores the new pad and master fields", () => {
    const layout = defaultLayout();
    layout.pads[5]!.pan = -0.6;
    layout.pads[5]!.filterType = "hp";
    layout.pads[5]!.decay = 2.5;
    layout.pads[6]!.pan = 1;
    layout.masterFx.pan = 0.4;
    layout.masterFx.gate = true;
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.pads[5]?.pan).toBe(-0.6);
    expect(loaded.pads[5]?.filterType).toBe("hp");
    expect(loaded.pads[5]?.decay).toBe(2.5);
    expect(loaded.pads[6]?.pan).toBe(1);
    expect(loaded.masterFx.pan).toBe(0.4);
    expect(loaded.masterFx.gate).toBe(true);
  });

  it("migrates old layouts missing the new fields to safe defaults", () => {
    // simulate a pre-pan/decay/gate save: strip every new field
    const old = defaultLayout();
    const stripped = JSON.parse(JSON.stringify(old)) as Record<string, unknown>;
    stripped.masterFx = { filter: 1, reverb: 0.25, delay: 0.18, drive: 0.06, stutter: false };
    stripped.pads = (stripped.pads as Record<string, unknown>[]).map((p) => {
      const { pan, filterType, decay, ...rest } = p;
      void pan;
      void filterType;
      void decay;
      return rest;
    });
    localStorage.setItem(KEY, JSON.stringify(stripped));
    const loaded = loadLayout();
    for (const pad of loaded.pads) {
      expect(pad.pan).toBe(0);
      expect(pad.filterType).toBe("lp");
      expect(pad.decay).toBe(0);
    }
    expect(loaded.masterFx.pan).toBe(0);
    expect(loaded.masterFx.gate).toBe(false);
    // pre-existing fields survive the migration
    expect(loaded.pads[0]?.sampleId).toBe("shAtmosPad");
    expect(loaded.masterFx.filter).toBe(1);
  });

  it("keeps user-sample ids even before the engine re-registers them", () => {
    const layout = defaultLayout();
    layout.pads[56]!.sampleId = "user-abc123-1";
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.pads[56]?.sampleId).toBe("user-abc123-1");
  });

  it("clamps the new fields into range", () => {
    const layout = defaultLayout();
    layout.pads[0]!.pan = 7;
    layout.pads[0]!.decay = -3;
    layout.masterFx.pan = -9;
    saveLayout(layout);
    const loaded = loadLayout();
    expect(loaded.pads[0]?.pan).toBe(1);
    expect(loaded.pads[0]?.decay).toBe(0);
    expect(loaded.masterFx.pan).toBe(-1);
  });
});
