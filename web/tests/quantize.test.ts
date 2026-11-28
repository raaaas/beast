import { describe, expect, it } from "vitest";
import { clampBpm, nextQuantizeCycle, onsetLatencyMs } from "../src/engine/quantize";
import { createDemoProject } from "../src/state/demoProject";
import {
  emptySelection,
  isSceneActive,
  launchScene,
  padPlayState,
  settleSelection,
  tapPad,
} from "../src/ui/play/selection";

const project = createDemoProject();
const kick = project.pads.find((pad) => pad.id === "kick-4x4")!;
const offbeat = project.pads.find((pad) => pad.id === "offbeat")!;
const clap = project.pads.find((pad) => pad.id === "clap-909")!;

describe("BPM clamp", () => {
  it("keeps one decimal place inside 60..200", () => {
    expect(clampBpm(145.5)).toBe(145.5);
    expect(clampBpm(59.9)).toBe(60);
    expect(clampBpm(200.4)).toBe(200);
  });
});

describe("nextQuantizeCycle", () => {
  it("rounds up to the requested grid", () => {
    expect(nextQuantizeCycle(3.2, "cycle")).toBe(4);
    expect(nextQuantizeCycle(3.2, "half")).toBe(3.5);
    expect(nextQuantizeCycle(3.2, "beat")).toBe(3.25);
    expect(nextQuantizeCycle(3.2, "now")).toBe(3.2);
  });

  it("starts immediately on a fresh scheduler", () => {
    expect(nextQuantizeCycle(0, "cycle")).toBe(0);
    expect(nextQuantizeCycle(0, "beat")).toBe(0);
  });

  it("predicts tap-to-onset latency from cycles and output latency", () => {
    // 0.8 cycles at cps 0.55 = 1.4545 s, plus 10 ms device latency.
    expect(onsetLatencyMs(3.2, 4, 0.55, 10)).toBeCloseTo(1464.5, 1);
    expect(onsetLatencyMs(4, 4, 0.55, 10)).toBe(10);
  });
});

describe("PlaySelection (quantized start/stop)", () => {
  it("does not start a queued pad before the next cycle", () => {
    const tapped = tapPad(emptySelection(), kick, project.pads, 3.2);
    expect(tapped.sounding).toEqual([]);
    expect(tapped.pending).toEqual({ padId: kick.id, action: "start", atCycle: 4 });
    expect(settleSelection(tapped, 3.2)).toBe(tapped);
    expect(settleSelection(tapped, 3.99)).toBe(tapped);
  });

  it("shows queued until the quantize point, then promotes", () => {
    const tapped = tapPad(emptySelection(), offbeat, project.pads, 3.2);
    expect(tapped.pending).toEqual({ padId: offbeat.id, action: "start", atCycle: 4 });
    expect(tapped.sounding).toEqual([]);
    expect(padPlayState(offbeat.id, tapped)).toBe("queued");

    const stillQueued = settleSelection(tapped, 3.9);
    expect(stillQueued).toBe(tapped);
    expect(padPlayState(offbeat.id, stillQueued)).toBe("queued");

    const settled = settleSelection(tapped, 4);
    expect(settled.pending).toBeNull();
    expect(settled.sounding).toEqual([offbeat.id]);
    expect(padPlayState(offbeat.id, settled)).toBe("playing");
  });

  it("replaces the pad in the same column only when the boundary arrives", () => {
    const playing = settleSelection(tapPad(emptySelection(), offbeat, project.pads, 3.2), 4);
    const switched = tapPad(playing, clap, project.pads, 4.4);
    expect(switched.sounding).toEqual([offbeat.id]);
    expect(switched.target).toEqual([clap.id]);
    expect(switched.pending?.atCycle).toBe(5);
    expect(padPlayState(offbeat.id, switched)).toBe("playing");
    expect(padPlayState(clap.id, switched)).toBe("queued");

    const settled = settleSelection(switched, 5);
    expect(settled.sounding).toEqual([clap.id]);
    expect(padPlayState(offbeat.id, settled)).toBe("idle");
    expect(padPlayState(clap.id, settled)).toBe("playing");
  });

  it("queues a stop for the playing pad", () => {
    const playing = settleSelection(tapPad(emptySelection(), kick, project.pads, 3.2), 4);
    const stopping = tapPad(playing, kick, project.pads, 4.6);
    expect(stopping.target).toEqual([]);
    expect(stopping.pending).toEqual({ padId: kick.id, action: "stop", atCycle: 5 });
    expect(padPlayState(kick.id, stopping)).toBe("queued");
    expect(settleSelection(stopping, 5).sounding).toEqual([]);
  });

  it("cancels a queued change when the same pad is tapped again", () => {
    const playing = settleSelection(tapPad(emptySelection(), offbeat, project.pads, 3.2), 4);
    const queued = tapPad(playing, clap, project.pads, 4.4);
    const cancelled = tapPad(queued, clap, project.pads, 4.6);
    expect(cancelled.pending).toBeNull();
    expect(cancelled.target).toEqual([offbeat.id]);
    expect(cancelled.sounding).toEqual([offbeat.id]);
  });

  it("tapping any pad replaces the ENTIRE selection, not just its column", () => {
    // Scene row 1 is playing (8 pads across all columns); tapping a bass pad
    // must queue a swap that leaves ONLY that pad playing.
    const scene = settleSelection(launchScene(emptySelection(), project.pads, 1, 9.2), 10);
    expect(scene.sounding.length).toBe(8);
    const swapped = tapPad(scene, project.pads.find((pad) => pad.id === "sub-roll")!, project.pads, 10.5);
    expect(swapped.target).toEqual(["sub-roll"]);
    const settled = settleSelection(swapped, 11);
    expect(settled.sounding).toEqual(["sub-roll"]);
  });

  it("launches a whole scene row and marks it active", () => {
    const launched = launchScene(emptySelection(), project.pads, 1, 9.2);
    expect(launched.pending?.atCycle).toBe(10);
    expect(launched.target.length).toBe(8);
    const settled = settleSelection(launched, 10);
    expect(isSceneActive(settled, project.pads, 1)).toBe(true);
    expect(isSceneActive(settled, project.pads, 2)).toBe(false);
  });
});
