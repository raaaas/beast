import assert from "node:assert/strict";
import test from "node:test";
import {
  appendWalzerTrack,
  compileWalzerToStrudel,
  parseWalzerSong,
  toggleTrackMute,
  toggleWalzerFormat,
  updateTrackDuring,
  updateTrackGain,
} from "./compiler.ts";
import { WALZER_TEMPLATES } from "./templates.ts";

test("parseWalzerSong parses labels, bpm, during ranges, intensity, duck, and mute", () => {
  const sample = `// song: Psy Test · 16 bars
setcpm(144 / 4)

kick:    s("bd*4").gain(0.95).during("1-16")
psybass: note("~ f1 f1 f1").s("sawtooth").duck(0.6).gain(0.8).during("5-16")
_arp:    note("f4 a4 c5").s("triangle").intensity(0.7).during("9-12")`;

  const parsed = parseWalzerSong(sample);
  assert.equal(parsed.format, "labels");
  assert.equal(parsed.title, "Psy Test");
  assert.equal(parsed.bpm, 144);
  assert.equal(parsed.totalBars, 16);
  assert.equal(parsed.diagnostics.length, 0);
  assert.equal(parsed.tracks.length, 3);

  const [kick, bass, arp] = parsed.tracks;
  assert.equal(kick?.muted, false);
  assert.equal(kick?.gain, 0.95);
  assert.deepEqual(bass?.ranges, [{ start: 5, end: 16 }]);
  assert.equal(bass?.duck, 0.6);
  assert.equal(arp?.muted, true);
  assert.equal(arp?.name, "arp");
  assert.equal(arp?.minIntensity, 0.7);
});

test("toggleWalzerFormat converts cleanly between Labels and Module syntax", () => {
  const original = WALZER_TEMPLATES[0]!.code;
  const asModule = toggleWalzerFormat(original);
  assert.match(asModule, /import \{ s, note, song, setcpm \} from "walzerjs";/);
  assert.match(asModule, /export default song\(/);

  const parsedMod = parseWalzerSong(asModule);
  assert.equal(parsedMod.format, "module");
  assert.equal(parsedMod.bpm, 138);
  assert.equal(parsedMod.tracks.length, parseWalzerSong(original).tracks.length);

  const backToLabels = toggleWalzerFormat(asModule);
  const parsedBack = parseWalzerSong(backToLabels);
  assert.equal(parsedBack.format, "labels");
  assert.equal(parsedBack.tracks.length, parsedMod.tracks.length);
});

test("timeline rewrite helpers update .during(), .gain(), mute, and append cleanly", () => {
  const base = WALZER_TEMPLATES[1]!.code;
  const moved = updateTrackDuring(base, "squelch", 9, 16);
  assert.deepEqual(
    parseWalzerSong(moved).tracks.find((t) => t.name === "squelch")?.ranges,
    [{ start: 9, end: 16 }],
  );

  const gained = updateTrackGain(moved, "kick", 0.72);
  assert.equal(parseWalzerSong(gained).tracks.find((t) => t.name === "kick")?.gain, 0.72);

  const muted = toggleTrackMute(gained, "hats");
  assert.equal(parseWalzerSong(muted).tracks.find((t) => t.name === "hats")?.muted, true);

  const appended = appendWalzerTrack(muted, "acid", 'note("f2 g2").s("sawtooth").gain(0.5)');
  assert.ok(parseWalzerSong(appended).tracks.some((t) => t.name === "acid"));
});

test("compileWalzerToStrudel filters muted tracks and intensity gates and strips Walzer methods", () => {
  const parsed = parseWalzerSong(WALZER_TEMPLATES[1]!.code);
  const lowIntensity = compileWalzerToStrudel(parsed, { intensity: 0.2, useAllBars: true });
  assert.doesNotMatch(lowIntensity, /\.during\(/);
  assert.doesNotMatch(lowIntensity, /\.intensity\(/);
  assert.doesNotMatch(lowIntensity, /\.duck\(/);
  assert.match(lowIntensity, /s\("bd\*4"\)/);
  assert.doesNotMatch(lowIntensity, /f4 f#4 a4/); // goaArp needs 0.7 intensity

  const highIntensity = compileWalzerToStrudel(parsed, { intensity: 1, useAllBars: true });
  assert.match(highIntensity, /f4 f#4 a4/);
});

test("diagnostics catch unbalanced parentheses and unterminated quotes with line numbers", () => {
  const broken = `setcpm(138 / 4)
kick: s("bd*4").gain(0.9
acid: note("f2 g2).s("sawtooth")`;
  const parsed = parseWalzerSong(broken);
  assert.ok(parsed.diagnostics.some((d) => d.line === 2 && d.severity === "error"));
  assert.ok(parsed.diagnostics.some((d) => d.line === 3 && d.severity === "error"));
});
