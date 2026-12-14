import test from "node:test";
import assert from "node:assert/strict";
import {
  claimAudioFocus,
  computePolyphonyHeadroom,
  createSoftLimiterCurve,
  registerAudioEngine,
  stopAllAudioEngines,
} from "./coordinator";
import {
  addChannel,
  addEffect,
  addPattern,
  setSongBpm,
  updateChannel,
  updateEffect,
  upsertKey,
} from "../daw/actions";
import {
  clampBeatForMode,
  collectNotesInWindow,
  computeMixerTopologySignature,
} from "../daw/audioEngine";
import { createPsytrance2026Song } from "../daw/presets";
import { composeProgram, countProgramLayers } from "../engine/composer";
import { createDemoProject } from "../state/demoProject";

test("DAW mixer topology signature stays stable during note, BPM, and gain/pan edits (no audio dropout)", () => {
  const base = createPsytrance2026Song();
  const baseSig = computeMixerTopologySignature(base);

  const patId = Object.keys(base.patterns)[0]!;
  const afterNote = upsertKey(base, patId, { key: 60, when: 0.5, duration: 0.25 }).song;
  assert.equal(computeMixerTopologySignature(afterNote), baseSig);

  const afterBpm = setSongBpm(afterNote, 145);
  assert.equal(computeMixerTopologySignature(afterBpm), baseSig);

  const afterGain = updateChannel(afterBpm, "main", { gain: 0.72, pan: -0.1 });
  assert.equal(computeMixerTopologySignature(afterGain), baseSig);

  // Structural changes DO trigger a clean topology rebuild
  const afterNewChannel = addChannel(afterGain, "Extra Bus").song;
  assert.notEqual(computeMixerTopologySignature(afterNewChannel), baseSig);

  const fxRes = addEffect(afterGain, "main", "delay");
  assert.notEqual(computeMixerTopologySignature(fxRes.song), baseSig);

  // Toggling an effect off changes topology
  const afterToggle = updateEffect(fxRes.song, fxRes.effectId, { toggle: false });
  assert.equal(computeMixerTopologySignature(afterToggle), baseSig);
});

test("DAW pattern playback isolates only the edited pattern and clamps beat bounds cleanly", () => {
  const base = createPsytrance2026Song();
  const created = addPattern(base, { type: "synth", name: "My Custom Lead" });
  const withNotes = upsertKey(created.song, created.patternId, {
    key: 66,
    when: 0,
    duration: 0.5,
  }).song;

  // Pattern mode schedules ONLY notes from the new custom pattern, not the full 16-bar song
  const patHits = collectNotesInWindow(withNotes, "pattern", created.patternId, 0, 4);
  assert.equal(patHits.length, 1);
  assert.equal(patHits[0]?.pattern.id, created.patternId);
  assert.equal(patHits[0]?.key.key, 66);

  // Song mode at beat 0 has many notes from the arrangement, completely distinct from the new pattern
  const songHits = collectNotesInWindow(withNotes, "song", created.patternId, 0, 4);
  assert.ok(songHits.length > 1);
  assert.ok(songHits.every((h) => h.pattern.id !== created.patternId));

  // Switching from song beat 34 to a 4-beat pattern clamps cleanly into [0, 4)
  assert.equal(clampBeatForMode(withNotes, "pattern", created.patternId, 34), 2);
  assert.equal(clampBeatForMode(withNotes, "pattern", created.patternId, 0), 0);
  assert.equal(clampBeatForMode(withNotes, "song", created.patternId, 999), 0);
});

test("polyphony headroom scales smoothly for 1..16 stacked layers without muting", () => {
  const g1 = computePolyphonyHeadroom(1);
  const g2 = computePolyphonyHeadroom(2);
  const g4 = computePolyphonyHeadroom(4);
  const g8 = computePolyphonyHeadroom(8);
  const g16 = computePolyphonyHeadroom(16);

  assert.equal(g1, 1);
  assert.ok(g2 < g1 && g2 >= 0.9);
  assert.ok(g4 < g2 && g4 > 0.6);
  assert.ok(g8 < g4 && g8 > 0.45);
  assert.ok(g16 <= g8 && g16 >= 0.38);

  const curve = createSoftLimiterCurve(513);
  assert.equal(curve.length, 513);
  assert.ok(Math.abs(curve[256]!) < 1e-6); // 0 -> 0
  assert.ok(curve[512]! <= 1.0001 && curve[512]! >= 0.99);
  assert.ok(curve[0]! >= -1.0001 && curve[0]! <= -0.99);
});

test("audio engine coordinator prevents cross-tab overlap and stops all engines on global stop", () => {
  const stopped: string[] = [];
  const offDaw = registerAudioEngine("daw", () => stopped.push("daw"));
  const offStrudel = registerAudioEngine("strudel", () => stopped.push("strudel"));
  const offPads = registerAudioEngine("launchpad", () => stopped.push("launchpad"));

  try {
    claimAudioFocus("daw");
    assert.deepEqual(stopped.sort(), ["launchpad", "strudel"]);

    stopped.length = 0;
    claimAudioFocus("strudel");
    assert.deepEqual(stopped.sort(), ["daw", "launchpad"]);

    stopped.length = 0;
    stopAllAudioEngines();
    assert.deepEqual(stopped.sort(), ["daw", "launchpad", "strudel"]);
  } finally {
    offDaw();
    offStrudel();
    offPads();
  }
});

test("PLAY composer isolates per-column orbits, preserves pad filter sweeps, and keeps all stacked layers", () => {
  const project = createDemoProject();
  // Stack 12 pads across multiple columns and rows simultaneously
  const twelveIds = project.pads.slice(0, 12).map((p) => p.id);
  const code = composeProgram(project, twelveIds);

  assert.equal(countProgramLayers(code), 12);
  // Different columns receive distinct Superdough orbits (.orbit(1) .. .orbit(8))
  assert.ok(code.includes(".orbit(1)"));
  assert.ok(code.includes(".orbit(3)"));
  assert.ok(code.includes(".orbit(8)"));

  // Pads with their own filter sweep (e.g., sub-roll with .lpf(1100)) keep it when channel LPF is wide open
  const subCode = composeProgram(project, ["sub-roll"]);
  assert.ok(subCode.includes(".lpf(1100)"));
  assert.ok(!subCode.includes(".lpf(18000)"));

  // When user dials channel LPF down to 700 Hz, channel LPF overrides cleanly
  const bassCh = project.channels.find((c) => c.col === 2)!;
  bassCh.lpf = 700;
  const filteredSub = composeProgram(project, ["sub-roll"]);
  assert.ok(filteredSub.includes(".lpf(700)"));
});
