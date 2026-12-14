import test from "node:test";
import assert from "node:assert/strict";
import {
  addBlock,
  addChannel,
  addEffect,
  addOscillator,
  addPattern,
  addSynth,
  addTrack,
  clonePattern,
  createHistory,
  dawSongToMidiSpecs,
  dawSongToWalzer,
  deleteBlock,
  deleteKey,
  deletePattern,
  duplicateBlock,
  moveBlock,
  parseGsSong,
  pushHistory,
  redoHistory,
  removeEffect,
  removeOscillator,
  resizeBlock,
  serializeGsSong,
  setSongBpm,
  toggleTrackMute,
  undoHistory,
  updateChannel,
  updateEffect,
  updateKey,
  updateOscillator,
  updateSynthEnv,
  updateSynthFilter,
  updateSynthLfo,
  upsertKey,
} from "./actions";
import {
  createBerlinMidnightSong,
  createBlankSong,
  createGoaPsytranceSong,
  createMidnightHorizonSong,
  createPsytrance2026Song,
  createVelvetLoungeSong,
  getActiveSection,
} from "./presets";
import { collectNotesInWindow } from "./audioEngine";

test("preset songs include synths, channels, patterns, tracks, and arranged blocks", () => {
  const song = createBerlinMidnightSong();
  assert.equal(song.bpm, 136);
  assert.ok(Object.keys(song.synths).length >= 3);
  assert.ok(Object.keys(song.channels).includes("main"));
  assert.ok(Object.keys(song.patterns).length >= 5);
  assert.ok(Object.keys(song.tracks).length >= 4);
  assert.ok(Object.keys(song.blocks).length >= 16);

  const goa = createGoaPsytranceSong();
  assert.equal(goa.bpm, 142);
});

test("arrangement blocks can be added, moved, resized, duplicated, and deleted", () => {
  const base = createBlankSong();
  const { song: s1, blockId } = addBlock(base, "pat-drums-1", "tr-1", 4);
  assert.ok(blockId);
  assert.equal(s1.blocks[blockId]?.when, 4);
  assert.equal(s1.blocks[blockId]?.duration, 4);

  const s2 = moveBlock(s1, blockId, "tr-2", 8);
  assert.equal(s2.blocks[blockId]?.trackId, "tr-2");
  assert.equal(s2.blocks[blockId]?.when, 8);

  const s3 = resizeBlock(s2, blockId, 8);
  assert.equal(s3.blocks[blockId]?.duration, 8);

  const { song: s4, blockId: dupId } = duplicateBlock(s3, blockId);
  assert.ok(dupId);
  assert.equal(s4.blocks[dupId]?.when, 16);
  assert.ok(s4.duration >= 24);

  const s5 = deleteBlock(s4, blockId);
  assert.equal(s5.blocks[blockId], undefined);
  assert.ok(s5.blocks[dupId]);
});

test("piano roll keys support per-note gain, pan, lowpass, and highpass parameters", () => {
  const base = createBlankSong();
  const { song: s1, keyId } = upsertKey(base, "pat-synth-1", {
    key: 60,
    when: 0.5,
    duration: 0.5,
    gain: 0.9,
    pan: -0.4,
    lowpass: 0.75,
    highpass: 0.1,
  });
  const created = s1.patterns["pat-synth-1"]?.keys[keyId];
  assert.ok(created);
  assert.equal(created.key, 60);
  assert.equal(created.pan, -0.4);
  assert.equal(created.lowpass, 0.75);

  const s2 = updateKey(s1, "pat-synth-1", keyId, {
    duration: 1.0,
    gain: 0.65,
    pan: 0.5,
    lowpass: 0.5,
    highpass: 0.25,
  });
  const updated = s2.patterns["pat-synth-1"]?.keys[keyId];
  assert.equal(updated?.duration, 1.0);
  assert.equal(updated?.gain, 0.65);
  assert.equal(updated?.pan, 0.5);
  assert.equal(updated?.highpass, 0.25);

  const s3 = deleteKey(s2, "pat-synth-1", keyId);
  assert.equal(s3.patterns["pat-synth-1"]?.keys[keyId], undefined);
});

test("patterns, tracks, synths, oscillators, channels, and effects mutate cleanly", () => {
  let song = createBlankSong();
  const patRes = addPattern(song, { type: "synth", name: "Acid Hook" });
  song = patRes.song;
  assert.equal(song.patterns[patRes.patternId]?.name, "Acid Hook");

  const cloned = clonePattern(song, patRes.patternId);
  song = cloned.song;
  assert.ok(song.patterns[cloned.patternId]?.name.includes("(Copy)"));
  song = deletePattern(song, cloned.patternId);
  assert.equal(song.patterns[cloned.patternId], undefined);

  const trRes = addTrack(song, "Lead Track");
  song = trRes.song;
  song = toggleTrackMute(song, trRes.trackId);
  assert.equal(song.tracks[trRes.trackId]?.toggle, false);

  const synRes = addSynth(song, "Sub Bass");
  song = synRes.song;
  song = addOscillator(song, synRes.synthId);
  const oscs = song.synths[synRes.synthId]!.oscillators;
  assert.equal(oscs.length, 2);
  song = updateOscillator(song, synRes.synthId, oscs[1]!.id, { type: "square", detune: -12, gain: 0.5 });
  assert.equal(song.synths[synRes.synthId]!.oscillators[1]!.detune, -12);
  song = removeOscillator(song, synRes.synthId, oscs[1]!.id);
  assert.equal(song.synths[synRes.synthId]!.oscillators.length, 1);

  song = updateSynthEnv(song, synRes.synthId, { attack: 0.05, release: 0.4 });
  song = updateSynthFilter(song, synRes.synthId, { cutoff: 1200, resonance: 8 });
  song = updateSynthLfo(song, synRes.synthId, { toggle: true, rate: 3.5, amp: 0.5 });
  assert.equal(song.synths[synRes.synthId]!.filter.cutoff, 1200);
  assert.equal(song.synths[synRes.synthId]!.lfo.toggle, true);

  const chRes = addChannel(song, "FX Bus");
  song = chRes.song;
  song = updateChannel(song, chRes.channelId, { gain: 0.7, pan: 0.25, solo: true });
  assert.equal(song.channels[chRes.channelId]?.solo, true);

  const fxRes = addEffect(song, chRes.channelId, "delay");
  song = fxRes.song;
  song = updateEffect(song, fxRes.effectId, { data: { feedback: 0.6 } });
  assert.equal(song.effects[fxRes.effectId]?.data.feedback, 0.6);
  song = removeEffect(song, fxRes.effectId);
  assert.equal(song.effects[fxRes.effectId], undefined);
});

test("undo and redo history restores song states deterministically", () => {
  const initial = createBerlinMidnightSong();
  let hist = createHistory(initial);
  hist = pushHistory(hist, setSongBpm(hist.present, 145));
  hist = pushHistory(hist, setSongBpm(hist.present, 150));
  assert.equal(hist.present.bpm, 150);

  hist = undoHistory(hist);
  assert.equal(hist.present.bpm, 145);
  hist = undoHistory(hist);
  assert.equal(hist.present.bpm, 136);

  hist = redoHistory(hist);
  assert.equal(hist.present.bpm, 145);
});

test(".gs JSON serialization round-trips and rejects malformed files", () => {
  const song = createBerlinMidnightSong();
  const json = serializeGsSong(song);
  const parsed = parseGsSong(json);
  assert.equal(parsed.name, song.name);
  assert.equal(parsed.bpm, song.bpm);
  assert.equal(Object.keys(parsed.blocks).length, Object.keys(song.blocks).length);

  assert.throws(() => parseGsSong("{not json"), /Invalid .gs JSON/);
  assert.throws(() => parseGsSong(JSON.stringify({ bpm: 120 })), /Missing master channel/);
});

test("collectNotesInWindow schedules notes for both song and pattern playback modes", () => {
  const song = createBerlinMidnightSong();
  const songHits = collectNotesInWindow(song, "song", "pat-drums-a", 0, 1);
  assert.ok(songHits.length >= 4);

  const patHits = collectNotesInWindow(song, "pattern", "pat-bass", 0, 1);
  assert.equal(patHits.length, 3); // 0.25, 0.5, 0.75
});

test("BEAST bridges compile GridSound song to valid Walzer code and Standard MIDI tracks", () => {
  const song = createBerlinMidnightSong();
  const walzer = dawSongToWalzer(song);
  assert.ok(walzer.includes("setcpm(136 / 4)"));
  assert.ok(walzer.includes(".during("));

  const midiSpecs = dawSongToMidiSpecs(song);
  assert.equal(midiSpecs.length, 4);
  assert.equal(midiSpecs[0]?.role, "drums");
  assert.equal(midiSpecs[0]?.channel, 9);
  assert.ok(midiSpecs.every((t) => t.notes.length > 0));
});

test("Solar Horizon 2026 Psytrance demo has 16 bars, 4 sections, rising lowpass bass sweep, and full exports", () => {
  const psy = createPsytrance2026Song();
  assert.equal(psy.bpm, 140);
  assert.equal(psy.duration, 64);
  assert.equal(psy.sections?.length, 4);
  assert.equal(Object.keys(psy.synths).length, 5);
  assert.equal(Object.keys(psy.channels).length, 7);
  assert.equal(Object.keys(psy.tracks).length, 6);

  // Active section resolution across all 4 chapters
  assert.equal(getActiveSection(psy, 0)?.id, "sec-intro");
  assert.equal(getActiveSection(psy, 20)?.id, "sec-build");
  assert.equal(getActiveSection(psy, 36)?.id, "sec-drop");
  assert.equal(getActiveSection(psy, 58)?.id, "sec-climax");

  // Rising per-note lowpass sweep in Bass Build pattern
  const bassBuildKeys = Object.values(psy.patterns["pat-psy-bass-build"]!.keys).sort(
    (a, b) => a.when - b.when,
  );
  assert.ok(bassBuildKeys.length >= 20);
  assert.ok(bassBuildKeys[0]!.lowpass < 0.3);
  assert.ok(bassBuildKeys[bassBuildKeys.length - 1]!.lowpass >= 0.98);

  // Progressive density across Intro -> Build -> Drop -> Climax
  const introNotes = collectNotesInWindow(psy, "song", "", 0, 16);
  const buildNotes = collectNotesInWindow(psy, "song", "", 16, 32);
  const dropNotes = collectNotesInWindow(psy, "song", "", 32, 48);
  const climaxNotes = collectNotesInWindow(psy, "song", "", 48, 64);
  assert.ok(introNotes.length > 0);
  assert.ok(buildNotes.length > introNotes.length);
  assert.ok(dropNotes.length > buildNotes.length);
  assert.ok(climaxNotes.length > dropNotes.length);

  // Round-trip serialization preserves sections
  const roundTrip = parseGsSong(serializeGsSong(psy));
  assert.equal(roundTrip.sections?.length, 4);
  assert.equal(roundTrip.sections?.[0]?.name, "01 · Atmospheric Intro");

  // Walzer and MIDI export on 6-track 2026 Psytrance demo
  const walzer = dawSongToWalzer(psy);
  assert.ok(walzer.includes("setcpm(140 / 4)"));
  const midiSpecs = dawSongToMidiSpecs(psy);
  assert.equal(midiSpecs.length, 6);
  assert.ok(midiSpecs.every((s) => s.notes.length > 0));
});

test("Midnight Horizon and Velvet Lounge real-world studio demos have complete arrangements, warm synths, and valid exports", () => {
  const mh = createMidnightHorizonSong();
  assert.equal(mh.bpm, 124);
  assert.equal(mh.duration, 64);
  assert.equal(mh.sections?.length, 4);
  assert.equal(Object.keys(mh.tracks).length, 6);
  assert.equal(Object.keys(mh.synths).length, 5);
  assert.equal(Object.keys(mh.channels).length, 7);

  // Zero raw square waves across flagship studio synths
  for (const synth of Object.values(mh.synths)) {
    for (const osc of synth.oscillators) {
      assert.notEqual(osc.type, "square", `Synth ${synth.name} should stay warm analog`);
    }
  }

  // Rising sub-bass lowpass sweep in build pattern
  const buildKeys = Object.values(mh.patterns["pat-mh-bass-build"]!.keys).sort(
    (a, b) => a.when - b.when,
  );
  assert.ok(buildKeys.length >= 16);
  assert.ok(buildKeys[0]!.lowpass <= 0.3);
  assert.ok(buildKeys[buildKeys.length - 1]!.lowpass >= 0.98);

  // Chapters resolve and build energy across the 16-bar journey
  assert.equal(getActiveSection(mh, 0)?.id, "mh-intro");
  assert.equal(getActiveSection(mh, 20)?.id, "mh-build");
  assert.equal(getActiveSection(mh, 36)?.id, "mh-drop");
  assert.equal(getActiveSection(mh, 52)?.id, "mh-climax");

  const introNotes = collectNotesInWindow(mh, "song", "", 0, 16);
  const dropNotes = collectNotesInWindow(mh, "song", "", 32, 48);
  const climaxNotes = collectNotesInWindow(mh, "song", "", 48, 64);
  assert.ok(introNotes.length > 0);
  assert.ok(dropNotes.length > introNotes.length);
  assert.ok(climaxNotes.length >= dropNotes.length);

  // Walzer & MIDI exports
  const walzer = dawSongToWalzer(mh);
  assert.ok(walzer.includes("setcpm(124 / 4)"));
  const midiSpecs = dawSongToMidiSpecs(mh);
  assert.equal(midiSpecs.length, 6);
  assert.ok(midiSpecs.every((s) => s.notes.length > 0));

  // Velvet Lounge 116 BPM Deep Rhodes House demo
  const vl = createVelvetLoungeSong();
  assert.equal(vl.bpm, 116);
  assert.equal(vl.sections?.length, 4);
  assert.equal(vl.synths["syn-mh-chords"]?.name, "Warm Rhodes Electric");
  const vlRoundTrip = parseGsSong(serializeGsSong(vl));
  assert.equal(vlRoundTrip.bpm, 116);
  assert.equal(vlRoundTrip.sections?.length, 4);
});

