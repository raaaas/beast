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

const cycleKick = { ...kick, quantize: "cycle" as const };
const cycleOffbeat = { ...offbeat, quantize: "cycle" as const };
const cycleClap = { ...clap, quantize: "cycle" as const };
const cycleKickHard = { ...project.pads.find((p) => p.id === "kick-hard")!, quantize: "cycle" as const };
const cyclePads = project.pads.map((p) => ({ ...p, quantize: "cycle" as const }));

describe("PlaySelection (multi-pad start/stop)", () => {
  it("stacks multiple pads immediately across columns and within the same column", () => {
    const kickHard = project.pads.find((p) => p.id === "kick-hard")!;
    const s1 = tapPad(emptySelection(), kick, project.pads, 3.2);
    expect(s1.sounding).toEqual([kick.id]);
    expect(s1.pending).toBeNull();

    const s2 = tapPad(s1, offbeat, project.pads, 3.25);
    expect(s2.sounding).toEqual([kick.id, offbeat.id]);

    // Same column as kick (col 0): must stack instead of replacing
    const s3 = tapPad(s2, kickHard, project.pads, 3.3);
    expect(s3.sounding).toEqual([kick.id, offbeat.id, kickHard.id]);
    expect(padPlayState(kick.id, s3)).toBe("playing");
    expect(padPlayState(offbeat.id, s3)).toBe("playing");
    expect(padPlayState(kickHard.id, s3)).toBe("playing");

    // Tapping one playing pad stops ONLY that pad
    const s4 = tapPad(s3, offbeat, project.pads, 3.4);
    expect(s4.sounding).toEqual([kick.id, kickHard.id]);
    expect(padPlayState(offbeat.id, s4)).toBe("idle");
    expect(padPlayState(kick.id, s4)).toBe("playing");
    expect(padPlayState(kickHard.id, s4)).toBe("playing");
  });

  it("launches a Solar Horizon scene row immediately and marks it active", () => {
    const launched = launchScene(emptySelection(), project.pads, 2, 9.2);
    expect(launched.pending).toBeNull();
    expect(launched.sounding.length).toBe(8);
    expect(isSceneActive(launched, project.pads, 2)).toBe(true);
    expect(isSceneActive(launched, project.pads, 1)).toBe(false);
  });

  it("does not start a cycle-quantized pad before the next cycle", () => {
    const tapped = tapPad(emptySelection(), cycleKick, cyclePads, 3.2);
    expect(tapped.sounding).toEqual([]);
    expect(tapped.pending).toEqual({ padId: cycleKick.id, action: "start", atCycle: 4 });
    expect(settleSelection(tapped, 3.2)).toBe(tapped);
    expect(settleSelection(tapped, 3.99)).toBe(tapped);
  });

  it("shows queued until the quantize point, then promotes", () => {
    const tapped = tapPad(emptySelection(), cycleOffbeat, cyclePads, 3.2);
    expect(tapped.pending).toEqual({ padId: cycleOffbeat.id, action: "start", atCycle: 4 });
    expect(tapped.sounding).toEqual([]);
    expect(padPlayState(cycleOffbeat.id, tapped)).toBe("queued");

    const stillQueued = settleSelection(tapped, 3.9);
    expect(stillQueued).toBe(tapped);
    expect(padPlayState(cycleOffbeat.id, stillQueued)).toBe("queued");

    const settled = settleSelection(tapped, 4);
    expect(settled.pending).toBeNull();
    expect(settled.sounding).toEqual([cycleOffbeat.id]);
    expect(padPlayState(cycleOffbeat.id, settled)).toBe("playing");
  });

  it("stacks quantized pads concurrently without cancelling already-playing pads", () => {
    const playing = settleSelection(tapPad(emptySelection(), cycleOffbeat, cyclePads, 3.2), 4);
    const stacked = tapPad(playing, cycleClap, cyclePads, 4.4);
    expect(stacked.sounding).toEqual([cycleOffbeat.id]);
    expect(stacked.target).toEqual([cycleOffbeat.id, cycleClap.id]);
    expect(stacked.pending?.atCycle).toBe(5);
    expect(padPlayState(cycleOffbeat.id, stacked)).toBe("playing");
    expect(padPlayState(cycleClap.id, stacked)).toBe("queued");

    // Also queue a third pad in another column before cycle 5 arrives
    const stacked3 = tapPad(stacked, cycleKickHard, cyclePads, 4.5);
    expect(stacked3.target).toEqual([cycleOffbeat.id, cycleClap.id, cycleKickHard.id]);
    expect(padPlayState(cycleClap.id, stacked3)).toBe("queued");
    expect(padPlayState(cycleKickHard.id, stacked3)).toBe("queued");

    const settled = settleSelection(stacked3, 5);
    expect(settled.sounding).toEqual([cycleOffbeat.id, cycleClap.id, cycleKickHard.id]);
    expect(padPlayState(cycleOffbeat.id, settled)).toBe("playing");
    expect(padPlayState(cycleClap.id, settled)).toBe("playing");
    expect(padPlayState(cycleKickHard.id, settled)).toBe("playing");
  });

  it("queues a stop for only the tapped playing pad", () => {
    const playing = settleSelection(
      tapPad(tapPad(emptySelection(), cycleKick, cyclePads, 3.2), cycleOffbeat, cyclePads, 3.3),
      4,
    );
    const stopping = tapPad(playing, cycleKick, cyclePads, 4.6);
    expect(stopping.target).toEqual([cycleOffbeat.id]);
    expect(stopping.pending).toEqual({ padId: cycleKick.id, action: "stop", atCycle: 5 });
    expect(padPlayState(cycleKick.id, stopping)).toBe("queued");
    expect(padPlayState(cycleOffbeat.id, stopping)).toBe("playing");
    expect(settleSelection(stopping, 5).sounding).toEqual([cycleOffbeat.id]);
  });

  it("cancels a queued start when the same pad is tapped again", () => {
    const playing = settleSelection(tapPad(emptySelection(), cycleOffbeat, cyclePads, 3.2), 4);
    const queued = tapPad(playing, cycleClap, cyclePads, 4.4);
    const cancelled = tapPad(queued, cycleClap, cyclePads, 4.6);
    expect(cancelled.pending).toBeNull();
    expect(cancelled.target).toEqual([cycleOffbeat.id]);
    expect(cancelled.sounding).toEqual([cycleOffbeat.id]);
  });

  it("launches a quantized scene row on the next cycle", () => {
    const launched = launchScene(emptySelection(), cyclePads, 1, 9.2);
    expect(launched.pending?.atCycle).toBe(10);
    expect(launched.target.length).toBe(8);
    const settled = settleSelection(launched, 10);
    expect(isSceneActive(settled, cyclePads, 1)).toBe(true);
    expect(isSceneActive(settled, cyclePads, 2)).toBe(false);
  });
});
