import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMidiFile,
  cleanMusicalTrack,
  midiTracksToWalzer,
  snapMidiToScale,
  type MidiTrackSpec,
} from "./midiExport.ts";

test("snapMidiToScale locks out-of-key pitches strictly onto F Phrygian scale tones", () => {
  // F Phrygian pitch classes: F(5), F#(6), G#(8), A#(10), C(0), C#(1), D#(3)
  const allowed = new Set([5, 6, 8, 10, 0, 1, 3]);
  for (let m = 36; m <= 72; m++) {
    const snapped = snapMidiToScale(m, 5, "phrygian");
    assert.ok(allowed.has(snapped % 12), `MIDI ${m} snapped to ${snapped} outside F Phrygian`);
  }
});

test("cleanMusicalTrack clamps bass register, deduplicates collisions, and snaps notes", () => {
  const noisy: MidiTrackSpec = {
    name: "Psy Bass",
    role: "bass",
    channel: 1,
    notes: [
      { step: 1, durationSteps: 1, midi: 88, velocity: 90 }, // way too high for bass
      { step: 1, durationSteps: 1, midi: 40, velocity: 110 }, // collision
      { step: 2, durationSteps: 1, midi: 43, velocity: 100 }, // G2 -> outside F Phrygian, snaps
    ],
  };
  const cleaned = cleanMusicalTrack(noisy, 5, "phrygian");
  assert.ok(cleaned.notes.length >= 1);
  for (const n of cleaned.notes) {
    assert.ok(n.midi >= 33 && n.midi <= 53, `Expected bass register, got ${n.midi}`);
  }
});

test("buildMidiFile generates a valid SMF Format 1 binary with MThd and MTrk chunks", () => {
  const tracks: MidiTrackSpec[] = [
    {
      name: "Kick & Hats",
      role: "drums",
      channel: 9,
      notes: [
        { step: 0, durationSteps: 1, midi: 36, velocity: 118 },
        { step: 4, durationSteps: 1, midi: 36, velocity: 118 },
        { step: 2, durationSteps: 1, midi: 46, velocity: 88 },
      ],
    },
    {
      name: "Acid 303",
      role: "bass",
      channel: 1,
      notes: [
        { step: 1, durationSteps: 2, midi: 41, velocity: 105 },
        { step: 5, durationSteps: 1, midi: 44, velocity: 98 },
      ],
    },
  ];
  const bytes = buildMidiFile(144, tracks);
  // Header magic "MThd"
  assert.equal(String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!), "MThd");
  // Format 1
  assert.equal((bytes[8]! << 8) | bytes[9]!, 1);
  // Track count = 1 tempo + 2 musical = 3
  assert.equal((bytes[10]! << 8) | bytes[11]!, 3);
  // First MTrk follows 14-byte header
  assert.equal(String.fromCharCode(bytes[14]!, bytes[15]!, bytes[16]!, bytes[17]!), "MTrk");
  assert.ok(bytes.byteLength > 80);
});

test("midiTracksToWalzer emits valid setcpm and named tracks", () => {
  const code = midiTracksToWalzer(144, "Extracted Goa", [
    {
      name: "Drums",
      role: "drums",
      channel: 9,
      notes: [{ step: 0, durationSteps: 1, midi: 36, velocity: 120 }],
    },
  ]);
  assert.match(code, /setcpm\(144 \/ 4\)/);
  assert.match(code, /drums:/);
  assert.match(code, /\.during\("1-16"\)/);
});
