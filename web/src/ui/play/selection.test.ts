import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { composeProgram } from "../../engine/composer";
import { createDemoProject } from "../../state/demoProject";
import {
  emptySelection,
  isSceneActive,
  launchScene,
  padPlayState,
  settleSelection,
  tapPad,
} from "./selection";
import { phaseLockedOffset } from "../../launchpad/engine";
import { defaultLayout } from "../../launchpad/store";

describe("PLAY multi-pad selection & composer", () => {
  const project = createDemoProject();
  const byId = (id: string) => {
    const pad = project.pads.find((p) => p.id === id);
    assert.ok(pad, `expected pad ${id}`);
    return pad;
  };

  it("prefills PLAY with Solar Horizon 140 BPM F# Phrygian Dominant stems", () => {
    assert.equal(project.master.bpm, 140);
    assert.deepEqual(
      project.scenes.map((s) => s.name),
      ["INTRO", "BUILD", "DROP A", "CLIMAX", "BREAK", "OUTRO"],
    );
    assert.equal(project.pads.length, 48);
    assert.equal(byId("kick-4x4").label, "PSY KICK");
    assert.equal(byId("reese-bs").label, "K-B-B-B");
    assert.equal(byId("rave-lead").label, "SOLAR FM");
    for (const pad of project.pads) {
      assert.equal(pad.quantize, "now");
    }
  });

  it("allows selecting arbitrary pads simultaneously across columns and within the same column", () => {
    const s1 = tapPad(emptySelection(), byId("kick-4x4"), project.pads, 2.3);
    const s2 = tapPad(s1, byId("offbeat"), project.pads, 2.4);
    const s3 = tapPad(s2, byId("kick-hard"), project.pads, 2.45); // same col 0 as kick-4x4
    const s4 = tapPad(s3, byId("reese-bs"), project.pads, 2.5);
    const s5 = tapPad(s4, byId("rave-lead"), project.pads, 2.55);

    assert.deepEqual(s5.sounding, ["kick-4x4", "offbeat", "kick-hard", "reese-bs", "rave-lead"]);
    assert.equal(s5.pending, null);
    for (const id of s5.sounding) {
      assert.equal(padPlayState(id, s5), "playing");
    }

    // Composer emits a $: line for every selected pad including same-column pads
    const code = composeProgram(project, s5.sounding);
    const patternLines = code.split("\n").filter((l) => l.startsWith("$:"));
    assert.equal(patternLines.length, 5);

    // Stopping one pad leaves all others playing
    const s6 = tapPad(s5, byId("kick-hard"), project.pads, 2.6);
    assert.deepEqual(s6.sounding, ["kick-4x4", "offbeat", "reese-bs", "rave-lead"]);
    assert.equal(padPlayState("kick-hard", s6), "idle");
    assert.equal(padPlayState("kick-4x4", s6), "playing");
  });

  it("handles concurrent quantized pads independently when quantize is cycle/beat", () => {
    const qPads = project.pads.map((p) => ({ ...p, quantize: "cycle" as const }));
    const beatPad = { ...byId("offbeat"), quantize: "beat" as const };
    const cyclePad = { ...byId("sub-roll"), quantize: "cycle" as const };

    const s1 = tapPad(emptySelection(), beatPad, qPads, 3.1);
    const s2 = tapPad(s1, cyclePad, qPads, 3.15);
    assert.equal(padPlayState(beatPad.id, s2), "queued");
    assert.equal(padPlayState(cyclePad.id, s2), "queued");
    assert.deepEqual(s2.sounding, []);

    // At 3.25 beatPad settles while cyclePad remains queued until 4.0
    const s3 = settleSelection(s2, 3.25);
    assert.deepEqual(s3.sounding, [beatPad.id]);
    assert.equal(padPlayState(beatPad.id, s3), "playing");
    assert.equal(padPlayState(cyclePad.id, s3), "queued");

    // At 4.0 both play together
    const s4 = settleSelection(s3, 4.0);
    assert.deepEqual(s4.sounding, [beatPad.id, cyclePad.id]);
    assert.equal(s4.pending, null);
  });

  it("launches a full scene row cleanly", () => {
    const s = launchScene(emptySelection(), project.pads, 2, 1.5);
    assert.equal(s.sounding.length, 8);
    assert.equal(isSceneActive(s, project.pads, 2), true);
  });
});

describe("PADS (Launchpad) Solar Horizon prefill & phase-lock math", () => {
  it("prefills Launchpad with Solar Horizon 140 BPM instant phase-locked loops", () => {
    const layout = defaultLayout();
    assert.equal(layout.bpm, 140);
    assert.equal(layout.pads.length, 64);
    for (let i = 0; i < 16; i++) {
      assert.equal(layout.pads[i]?.mode, "loop");
      assert.equal(layout.pads[i]?.quantize, "off");
      assert.ok(layout.pads[i]?.sampleId?.startsWith("sh"), `pad ${i} should be a Solar Horizon stem`);
    }
  });

  it("computes beat-aligned loop offset for simultaneous phase-locked triggers", () => {
    // At 140 BPM, 1 bar = 4 * 60/140 = 1.7142857s
    const barSec = (60 / 140) * 4;
    const t0 = 12.0;
    const offset = phaseLockedOffset(t0 + barSec * 2 + 0.5, t0, 1, barSec);
    assert.ok(Math.abs(offset - 0.5) < 1e-6);
  });
});
