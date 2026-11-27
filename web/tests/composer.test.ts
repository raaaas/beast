import { describe, expect, it } from "vitest";
import { composeProgram } from "../src/engine/composer";
import { createDemoProject } from "../src/state/demoProject";
import type { Project } from "../src/state/types";
import { control, evaluateProgram, onsets } from "./helpers/evalProgram";

const KICK = "kick-4x4";
const OFFBEAT = "offbeat";
const CLAP = "clap-909";

function demo(): Project {
  return createDemoProject();
}

function setChannel(
  project: Project,
  col: number,
  patch: { gain?: number; pan?: number; lpf?: number; muted?: boolean; solo?: boolean },
) {
  const channel = project.channels.find((item) => item.col === col);
  if (!channel) throw new Error(`missing channel ${col}`);
  Object.assign(channel, patch);
}

describe("composeProgram", () => {
  it("emits exactly one $: line per active pad plus one master all() line", () => {
    const project = demo();
    const code = composeProgram(project, [KICK, OFFBEAT]);
    const lines = code.split("\n");
    expect(lines.filter((line) => line.startsWith("$:"))).toHaveLength(2);
    expect(lines.filter((line) => line.startsWith("all("))).toHaveLength(1);
    expect(code).toContain(`$: (s("sbd*4")`);
    expect(code).toContain(".gain(0.9)");
    expect(code).toContain(".pan(0)");
    expect(code).toContain(".lpf(18000)");
  });

  it("ignores ids that are not in the project and pads in muted channels", () => {
    const project = demo();
    setChannel(project, 0, { muted: true });
    expect(composeProgram(project, [KICK])).toBe("silence");
    expect(composeProgram(project, ["does-not-exist"])).toBe("silence");
  });

  it("applies channel gain to the evaluated pattern values (gain proof)", async () => {
    const quiet = demo();
    setChannel(quiet, 0, { gain: 0.2 });
    const loud = demo();
    setChannel(loud, 0, { gain: 0.9 });

    const quietOnsets = onsets(await evaluateProgram(composeProgram(quiet, [KICK])));
    const loudOnsets = onsets(await evaluateProgram(composeProgram(loud, [KICK])));

    expect(quietOnsets).toHaveLength(4);
    expect(loudOnsets).toHaveLength(4);
    for (const hap of quietOnsets) expect(control(hap, "gain")).toBe(0.2);
    for (const hap of loudOnsets) expect(control(hap, "gain")).toBe(0.9);
    // The output pattern really differs, not just the source string.
    expect(quietOnsets.map((hap) => control(hap, "gain"))).not.toEqual(
      loudOnsets.map((hap) => control(hap, "gain")),
    );
  });

  it("applies master volume as postgain on every event", async () => {
    const project = demo();
    project.master.volume = 0.42;
    const events = onsets(await evaluateProgram(composeProgram(project, [KICK, OFFBEAT])));
    expect(events.length).toBeGreaterThan(0);
    for (const hap of events) expect(control(hap, "postgain")).toBe(0.42);
  });

  it("applies channel pan and lpf (cutoff) to the evaluated events", async () => {
    const project = demo();
    setChannel(project, 0, { pan: -0.4, lpf: 900 });
    const events = onsets(await evaluateProgram(composeProgram(project, [KICK])));
    expect(events).toHaveLength(4);
    for (const hap of events) {
      expect(control(hap, "pan")).toBe(-0.4);
      // Strudel's .lpf() writes the `cutoff` control (core/controls.mjs).
      expect(control(hap, "cutoff")).toBe(900);
    }
  });

  it("mute removes a channel's events", async () => {
    const project = demo();
    setChannel(project, 0, { muted: true });
    const events = onsets(await evaluateProgram(composeProgram(project, [KICK, OFFBEAT])), 0, 2);
    expect(events.length).toBeGreaterThan(0);
    expect(events.some((hap) => control(hap, "s") === "sbd")).toBe(false);
    expect(events.some((hap) => control(hap, "s") === "white")).toBe(true);
  });

  it("solo overrides mute and silences every other channel", async () => {
    const project = demo();
    setChannel(project, 1, { solo: true, muted: true });
    const events = onsets(await evaluateProgram(composeProgram(project, [KICK, OFFBEAT])), 0, 2);
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((hap) => control(hap, "s") === "white")).toBe(true);
  });

  it("enforces one pad per column defensively", () => {
    const code = composeProgram(demo(), [KICK, CLAP]);
    // CLAP is column 1, so both are kept; two pads in the same column collapse.
    expect(code.split("\n").filter((line) => line.startsWith("$:"))).toHaveLength(2);
    const sameColumn = composeProgram(demo(), [KICK, "kick-hard"]);
    expect(sameColumn.split("\n").filter((line) => line.startsWith("$:"))).toHaveLength(1);
  });

  it("keeps optional masterCode global patterns", () => {
    const project = demo();
    project.masterCode = 'setcps(0.5)\n$: note("c2").s("sine")';
    const code = composeProgram(project, [KICK]);
    expect(code).toContain('$: note("c2").s("sine")');
    expect(code).toContain("setcps(0.5)");
  });
});
