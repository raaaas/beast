import { describe, expect, it } from "vitest";
import { beatAt, cutoffHz, masterFilterHz, nextGridTime, phaseLockedOffset, secondsPerBeat } from "../engine";

// bpm 120 => 0.5s per beat, 2s per bar
const BPM = 120;
const T0 = 10;

describe("secondsPerBeat", () => {
  it("maps bpm to seconds", () => {
    expect(secondsPerBeat(120)).toBe(0.5);
    expect(secondsPerBeat(60)).toBe(1);
  });
});

describe("nextGridTime", () => {
  it("rounds up to the next boundary strictly after now", () => {
    // now = t0 + 0.3s
    const now = T0 + 0.3;
    expect(nextGridTime(now, T0, BPM, "beat")).toBe(T0 + 0.5); // next beat
    expect(nextGridTime(now, T0, BPM, "half")).toBe(T0 + 1.0); // next half bar
    expect(nextGridTime(now, T0, BPM, "bar")).toBe(T0 + 2.0); // next bar
  });

  it("fires immediately for quantize off", () => {
    expect(nextGridTime(T0 + 0.3, T0, BPM, "off")).toBe(T0 + 0.3);
  });

  it("waits for the grid when now lands exactly on a boundary", () => {
    const now = T0 + 1.0;
    expect(nextGridTime(now, T0, BPM, "beat")).toBe(T0 + 1.5);
  });

  it("clamps to the grid origin when now is before it", () => {
    expect(nextGridTime(T0 - 5, T0, BPM, "bar")).toBe(T0);
    expect(nextGridTime(T0 - 5, T0, BPM, "off")).toBe(T0 - 5);
  });

  it("keeps loop pads on the same shared grid", () => {
    // two taps inside the same beat land on the identical boundary
    expect(nextGridTime(T0 + 0.01, T0, BPM, "bar")).toBe(nextGridTime(T0 + 0.4, T0, BPM, "bar"));
  });
});

describe("beatAt", () => {
  it("reports bar, beat and in-beat position", () => {
    const b = beatAt(T0 + 2.6, T0, BPM); // 1 bar + 1 beat + 20% in
    expect(b.bar).toBe(1);
    expect(b.beat).toBe(1);
    expect(b.pos).toBeCloseTo(0.2, 5);
  });

  it("stays at zero before the grid starts", () => {
    const b = beatAt(T0 - 1, T0, BPM);
    expect(b).toEqual({ bar: 0, beat: 0, pos: 0 });
  });

  it("wraps pos back to 0 exactly on each beat", () => {
    const b = beatAt(T0 + 1.0, T0, BPM);
    expect(b.beat).toBe(2);
    expect(b.pos).toBe(0);
  });
});

describe("filter mappings", () => {
  it("maps cutoff 0..1 to ~120Hz..18kHz exponentially", () => {
    expect(cutoffHz(0)).toBeCloseTo(120, 0);
    expect(cutoffHz(1)).toBeCloseTo(18000, 0);
    expect(cutoffHz(0.5)).toBeGreaterThan(cutoffHz(0.25));
  });

  it("maps master filter 0..1 to ~200Hz..18kHz exponentially", () => {
    expect(masterFilterHz(0)).toBeCloseTo(200, 0);
    expect(masterFilterHz(1)).toBeCloseTo(18000, 0);
  });
});

describe("phaseLockedOffset", () => {
  it("aligns a newly triggered loop buffer to the shared beat clock", () => {
    // 1-bar loop at 120 BPM = 2.0s; launched 0.75s after t0 -> offset 0.75s
    expect(phaseLockedOffset(10.75, 10, 1, 2.0)).toBeCloseTo(0.75, 5);
    // wraps cleanly across multiple bars
    expect(phaseLockedOffset(15.25, 10, 1, 2.0)).toBeCloseTo(1.25, 5);
    // scales by playback rate when pitched
    expect(phaseLockedOffset(10.5, 10, 2, 2.0)).toBeCloseTo(1.0, 5);
  });

  it("returns 0 when elapsed time is non-positive or buffer duration is invalid", () => {
    expect(phaseLockedOffset(9.5, 10, 1, 2.0)).toBe(0);
    expect(phaseLockedOffset(10.5, 10, 1, 0)).toBe(0);
  });
});
