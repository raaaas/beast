import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLyriaPrompt,
  computeWaveformPeaks,
  formatTimeSec,
  REAL_MUSIC_PRESETS,
  slugifyFilename,
  validateMusicRequest,
} from "./realMusic";

test("REAL_MUSIC_PRESETS includes diverse real-world genres with non-empty prompts", () => {
  assert.ok(REAL_MUSIC_PRESETS.length >= 5);
  for (const preset of REAL_MUSIC_PRESETS) {
    assert.ok(preset.id.length > 0);
    assert.ok(preset.title.length > 0);
    assert.ok(preset.prompt.length > 40);
    assert.ok(preset.bpm >= 70 && preset.bpm <= 180);
  }
});

test("validateMusicRequest rejects empty, too-short, invalid BPM, and unknown models", () => {
  assert.equal(validateMusicRequest({ prompt: "" }).ok, false);
  assert.equal(validateMusicRequest({ prompt: "   " }).ok, false);
  assert.equal(validateMusicRequest({ prompt: "hi" }).ok, false);
  assert.equal(validateMusicRequest({ prompt: "Warm neo-soul jazz groove", bpm: 30 }).ok, false);
  assert.equal(validateMusicRequest({ prompt: "Warm neo-soul jazz groove", bpm: 240 }).ok, false);
  assert.equal(
    validateMusicRequest({
      prompt: "Warm neo-soul jazz groove",
      model: "invalid-model" as "lyria-3-clip-preview",
    }).ok,
    false,
  );
  assert.equal(
    validateMusicRequest({
      prompt: "Warm neo-soul jazz groove with Fender Rhodes",
      model: "lyria-3-clip-preview",
      bpm: 94,
    }).ok,
    true,
  );
});

test("buildLyriaPrompt formats clip vs full-length and instrumental vs vocal directives", () => {
  const clipInstrumental = buildLyriaPrompt({
    prompt: "Deep melodic techno club track",
    genre: "Melodic Techno",
    bpm: 132,
    model: "lyria-3-clip-preview",
    instrumental: true,
  });
  assert.ok(clipInstrumental.includes("30-second"));
  assert.ok(clipInstrumental.includes("Instrumental only"));
  assert.ok(clipInstrumental.includes("132 BPM"));

  const fullVocal = buildLyriaPrompt({
    prompt: "Warm neo-soul ballad",
    genre: "Neo-Soul",
    bpm: 90,
    model: "lyria-3-pro-preview",
    instrumental: false,
    lyrics: "Midnight city lights on wet concrete",
  });
  assert.ok(fullVocal.includes("full-length"));
  assert.ok(fullVocal.includes("lead vocals"));
  assert.ok(fullVocal.includes("Midnight city lights on wet concrete"));
});

test("formatTimeSec formats durations cleanly", () => {
  assert.equal(formatTimeSec(0), "0:00");
  assert.equal(formatTimeSec(9.8), "0:09");
  assert.equal(formatTimeSec(65), "1:05");
  assert.equal(formatTimeSec(185.2), "3:05");
  assert.equal(formatTimeSec(null), "0:00");
  assert.equal(formatTimeSec(-5), "0:00");
});

test("computeWaveformPeaks returns normalized peak array", () => {
  const samples = new Float32Array(1000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin(i * 0.1) * (i / samples.length);
  }
  const peaks = computeWaveformPeaks(samples, 32);
  assert.equal(peaks.length, 32);
  assert.ok(peaks.every((p) => p >= 0.06 && p <= 1));
  assert.ok(peaks[31]! > peaks[0]!);
});

test("slugifyFilename maps MIME types to clean extensions", () => {
  assert.equal(slugifyFilename("Solar Horizon (140 BPM)", "audio/mpeg"), "solar-horizon-140-bpm.mp3");
  assert.equal(slugifyFilename("Studio Master!", "audio/wav"), "studio-master.wav");
  assert.equal(slugifyFilename("   ", "audio/mpeg"), "beast-studio-track.mp3");
});
