import {
  cleanMusicalTrack,
  midiTracksToPadCodes,
  midiTracksToWalzer,
  pcToRootName,
  SCALE_INTERVALS,
  type MidiNoteEvent,
  type MidiTrackSpec,
} from "./midiExport";

export type StemBandId = "subKick" | "bass" | "lead" | "hats";

export interface ExtractedStem {
  id: StemBandId;
  label: string;
  color: string;
  freqLabel: string;
  buffer: AudioBuffer;
  peaks: number[];
  energy: number;
}

export interface DspAnalysisResult {
  bpm: number;
  rootPc: number;
  rootName: string;
  scale: string;
  genre: string;
  moodSummary: string;
  tracks: MidiTrackSpec[];
  walzerCode: string;
  padCodes: { drums: string; bass: string; synth: string; ai: string };
  summaryForGemini: {
    bpm: number;
    root: string;
    scale: string;
    bandEnergy: Record<StemBandId, number>;
    kickSteps: number[];
    hatSteps: number[];
    bassSteps: number[];
    leadSteps: number[];
  };
}

let sharedCtx: AudioContext | null = null;
let activeStemSource: AudioBufferSourceNode | null = null;

function getAudioContext(): AudioContext {
  if (!sharedCtx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new AC();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

export function stopStemPlayback() {
  if (activeStemSource) {
    try {
      activeStemSource.stop();
      activeStemSource.disconnect();
    } catch {
      // already stopped
    }
    activeStemSource = null;
  }
}

export function playAudioBuffer(buffer: AudioBuffer, onEnded?: () => void) {
  stopStemPlayback();
  const ctx = getAudioContext();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.onended = () => {
    if (activeStemSource === src) activeStemSource = null;
    onEnded?.();
  };
  activeStemSource = src;
  src.start();
}

export async function fetchAudioFromUrl(url: string): Promise<{ arrayBuffer: ArrayBuffer; contentType: string }> {
  const res = await fetch("/api/audio/fetch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    let msg = `Failed to download audio (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // keep default
    }
    throw new Error(msg);
  }
  const contentType = res.headers.get("content-type") || "audio/mpeg";
  const arrayBuffer = await res.arrayBuffer();
  return { arrayBuffer, contentType };
}

export async function decodeAudioDataBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  return ctx.decodeAudioData(arrayBuffer.slice(0));
}

/** Synthesize a rich 4-second electronic club demo clip offline so users can test end-to-end immediately */
export async function createClubDemoAudio(style: "techno" | "psytrance" | "psycho"): Promise<AudioBuffer> {
  const bpm = style === "psycho" ? 150 : style === "psytrance" ? 144 : 138;
  const sr = 44100;
  const stepSec = 60 / bpm / 4;
  const totalSteps = 32;
  const duration = totalSteps * stepSec + 0.15;
  const offline = new OfflineAudioContext(2, Math.floor(sr * duration), sr);

  const rootFreq = style === "psycho" ? 41.2 : 43.65; // E1 or F1

  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepSec;

    // 4-on-the-floor kick
    if (s % 4 === 0) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(style === "techno" ? 210 : 420, t);
      osc.frequency.exponentialRampToValueAtTime(rootFreq, t + 0.055);
      g.gain.setValueAtTime(0.95, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }

    // Bass / Psy K-B-B-B / Acid 303
    const bassOn =
      style === "techno"
        ? s % 2 === 1 || s % 4 === 2
        : s % 4 !== 0;
    if (bassOn) {
      const osc = offline.createOscillator();
      const flt = offline.createBiquadFilter();
      const g = offline.createGain();
      osc.type = "sawtooth";
      const mult = s % 16 === 14 ? 1.059 : s % 16 === 15 ? 1.189 : 1;
      osc.frequency.setValueAtTime(rootFreq * mult, t);
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(style === "techno" ? 320 : 1200, t);
      flt.frequency.exponentialRampToValueAtTime(140, t + stepSec * 0.85);
      flt.Q.value = style === "psytrance" ? 6 : 9;
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 0.9);
      osc.connect(flt);
      flt.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + stepSec * 0.95);
    }

    // Offbeat hats
    if (s % 2 === 1 || s % 4 === 2) {
      const noiseBuf = offline.createBuffer(1, Math.floor(sr * 0.06), sr);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = offline.createBufferSource();
      src.buffer = noiseBuf;
      const hp = offline.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 6200;
      const g = offline.createGain();
      g.gain.setValueAtTime(s % 4 === 2 ? 0.28 : 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      src.connect(hp);
      hp.connect(g);
      g.connect(offline.destination);
      src.start(t);
    }

    // Resonant Psy / Acid Synth Lead
    const leadPattern = [0, 1, 3, 7, 1, 3, 8, 7];
    if (s % 2 === 0 || (style !== "techno" && s % 3 === 0)) {
      const semi = leadPattern[(s / 2) | 0 % leadPattern.length] ?? 0;
      const freq = rootFreq * 4 * Math.pow(2, semi / 12);
      const osc = offline.createOscillator();
      const flt = offline.createBiquadFilter();
      const g = offline.createGain();
      osc.type = style === "psycho" ? "square" : "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(1200 + (s % 8) * 360, t);
      flt.Q.value = 7;
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 1.4);
      osc.connect(flt);
      flt.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + stepSec * 1.5);
    }
  }

  return offline.startRendering();
}

function computePeaksAndRms(buf: AudioBuffer, bars = 48): { peaks: number[]; rms: number } {
  const ch = buf.getChannelData(0);
  const block = Math.max(1, Math.floor(ch.length / bars));
  const peaks: number[] = [];
  let sumSq = 0;
  for (let b = 0; b < bars; b++) {
    let max = 0;
    const start = b * block;
    const end = Math.min(ch.length, start + block);
    for (let i = start; i < end; i++) {
      const v = Math.abs(ch[i] ?? 0);
      if (v > max) max = v;
      sumSq += v * v;
    }
    peaks.push(max);
  }
  const maxPeak = Math.max(0.001, ...peaks);
  return {
    peaks: peaks.map((p) => p / maxPeak),
    rms: Math.sqrt(sumSq / Math.max(1, ch.length)),
  };
}

async function filterBand(
  source: AudioBuffer,
  setup: (offline: OfflineAudioContext, src: AudioBufferSourceNode) => AudioNode,
): Promise<AudioBuffer> {
  const maxFrames = Math.min(source.length, source.sampleRate * 20);
  const offline = new OfflineAudioContext(source.numberOfChannels, maxFrames, source.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = source;
  const tail = setup(offline, src);
  tail.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

/** Separate decoded audio into 4 playable frequency-isolated club stem layers */
export async function separateAudioIntoStems(source: AudioBuffer): Promise<ExtractedStem[]> {
  const [subBuf, bassBuf, leadBuf, hatBuf] = await Promise.all([
    filterBand(source, (ctx, src) => {
      const lp1 = ctx.createBiquadFilter();
      lp1.type = "lowpass";
      lp1.frequency.value = 145;
      const lp2 = ctx.createBiquadFilter();
      lp2.type = "lowpass";
      lp2.frequency.value = 145;
      src.connect(lp1);
      lp1.connect(lp2);
      return lp2;
    }),
    filterBand(source, (ctx, src) => {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 85;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 460;
      src.connect(hp);
      hp.connect(lp);
      return lp;
    }),
    filterBand(source, (ctx, src) => {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3600;
      src.connect(hp);
      hp.connect(lp);
      return lp;
    }),
    filterBand(source, (ctx, src) => {
      const hp1 = ctx.createBiquadFilter();
      hp1.type = "highpass";
      hp1.frequency.value = 3400;
      const hp2 = ctx.createBiquadFilter();
      hp2.type = "highpass";
      hp2.frequency.value = 3400;
      src.connect(hp1);
      hp1.connect(hp2);
      return hp2;
    }),
  ]);

  const specs: { id: StemBandId; label: string; color: string; freqLabel: string; buffer: AudioBuffer }[] = [
    { id: "subKick", label: "SUB & KICK", color: "#b6ff3b", freqLabel: "20–145 Hz", buffer: subBuf },
    { id: "bass", label: "BASS & 303", color: "#22d3ee", freqLabel: "85–460 Hz", buffer: bassBuf },
    { id: "lead", label: "SYNTH & LEAD", color: "#d946ef", freqLabel: "420–3.6 kHz", buffer: leadBuf },
    { id: "hats", label: "HATS & PERC", color: "#fbbf24", freqLabel: "3.4–16 kHz", buffer: hatBuf },
  ];

  return specs.map((s) => {
    const { peaks, rms } = computePeaksAndRms(s.buffer);
    return {
      ...s,
      peaks,
      energy: Number(rms.toFixed(4)),
    };
  });
}

function estimateClubBpm(subBuf: AudioBuffer): number {
  const ch = subBuf.getChannelData(0);
  const sr = subBuf.sampleRate;
  const hop = Math.floor(sr / 100); // 100 Hz envelope
  const frames = Math.min(1200, Math.floor(ch.length / hop));
  const env = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    const off = i * hop;
    for (let j = 0; j < hop; j++) {
      const v = ch[off + j] ?? 0;
      sum += v * v;
    }
    env[i] = Math.sqrt(sum / hop);
  }
  // Half-wave rectified onset difference
  const onset = new Float32Array(frames);
  for (let i = 1; i < frames; i++) {
    onset[i] = Math.max(0, (env[i] ?? 0) - (env[i - 1] ?? 0));
  }

  let bestBpm = 138;
  let bestScore = -1;
  for (let bpm = 122; bpm <= 156; bpm++) {
    const lag = Math.round((60 / bpm) * 100);
    let score = 0;
    for (let i = lag; i < frames; i++) {
      score += (onset[i] ?? 0) * (onset[i - lag] ?? 0);
    }
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }
  return bestBpm;
}

function detectBandOnsetSteps(buf: AudioBuffer, bpm: number, steps = 32, thresholdRatio = 0.42): number[] {
  const ch = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const stepSamples = Math.max(1, Math.floor((60 / bpm / 4) * sr));
  const energies: number[] = [];
  for (let s = 0; s < steps; s++) {
    const start = s * stepSamples;
    if (start >= ch.length) break;
    const end = Math.min(ch.length, start + stepSamples);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const v = ch[i] ?? 0;
      sum += v * v;
    }
    energies.push(Math.sqrt(sum / Math.max(1, end - start)));
  }
  const peak = Math.max(0.0001, ...energies);
  const hits: number[] = [];
  for (let s = 0; s < energies.length; s++) {
    const e = (energies[s] ?? 0) / peak;
    const prev = s > 0 ? (energies[s - 1] ?? 0) / peak : 0;
    if (e >= thresholdRatio && e >= prev * 0.88) {
      hits.push(s);
    }
  }
  return hits;
}

function estimateRootPc(bassBuf: AudioBuffer): number {
  const ch = bassBuf.getChannelData(0);
  const sr = bassBuf.sampleRate;
  const len = Math.min(ch.length, sr * 4);
  // Zero-crossing / autocorrelation pitch estimate in bass range (36..110 Hz)
  let bestPc = 5; // F default
  let bestCorr = -1;
  const minLag = Math.floor(sr / 115);
  const maxLag = Math.floor(sr / 36);
  for (let lag = minLag; lag <= maxLag; lag += 3) {
    let corr = 0;
    for (let i = 0; i < Math.min(4096, len - lag); i += 2) {
      corr += (ch[i] ?? 0) * (ch[i + lag] ?? 0);
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      const hz = sr / lag;
      const midi = Math.round(69 + 12 * Math.log2(hz / 440));
      bestPc = ((midi % 12) + 12) % 12;
    }
  }
  return bestPc;
}

/** Build clean, scale-locked, genre-authentic musical MIDI from the 4 separated stems */
export function analyzeStemsLocally(
  stems: ExtractedStem[],
  requestedGenre: "auto" | "techno" | "psytrance" | "psycho" | "acid",
): DspAnalysisResult {
  const sub = stems.find((s) => s.id === "subKick")!;
  const bass = stems.find((s) => s.id === "bass")!;
  const lead = stems.find((s) => s.id === "lead")!;
  const hats = stems.find((s) => s.id === "hats")!;

  const detectedBpm = estimateClubBpm(sub.buffer);
  const bpm =
    requestedGenre === "psycho"
      ? Math.max(146, detectedBpm)
      : requestedGenre === "psytrance"
        ? Math.max(140, Math.min(148, detectedBpm))
        : detectedBpm;

  const rootPc = estimateRootPc(bass.buffer);
  const rootName = pcToRootName(rootPc);
  const genre =
    requestedGenre !== "auto"
      ? requestedGenre
      : bpm >= 147
        ? "psycho"
        : bpm >= 141
          ? "psytrance"
          : "techno";

  const scale =
    genre === "psytrance" || genre === "psycho"
      ? "phrygian"
      : genre === "acid"
        ? "harmonic_minor"
        : "minor";

  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.phrygian!;

  const kickSteps = detectBandOnsetSteps(sub.buffer, bpm, 32, 0.5);
  const hatSteps = detectBandOnsetSteps(hats.buffer, bpm, 32, 0.36);
  const bassSteps = detectBandOnsetSteps(bass.buffer, bpm, 32, 0.34);
  const leadSteps = detectBandOnsetSteps(lead.buffer, bpm, 32, 0.42);

  // Build musical drum MIDI (ensure rock-solid 4x4 kick anchor + detected hats/claps)
  const drumNotes: MidiNoteEvent[] = [];
  const kickSet = new Set(kickSteps.length >= 4 ? kickSteps : [0, 4, 8, 12, 16, 20, 24, 28]);
  for (const s of kickSet) {
    drumNotes.push({ step: s, durationSteps: 1, midi: 36, velocity: 118 });
  }
  for (const s of [4, 12, 20, 28]) {
    drumNotes.push({ step: s, durationSteps: 1, midi: 38, velocity: 98 });
  }
  const finalHats = hatSteps.length >= 4 ? hatSteps : [2, 6, 10, 14, 18, 22, 26, 30];
  for (const s of finalHats) {
    drumNotes.push({ step: s, durationSteps: 1, midi: s % 4 === 2 ? 46 : 42, velocity: s % 4 === 2 ? 96 : 74 });
  }

  // Build musical Bass MIDI locked to root & genre groove
  const bassBase = 36 + rootPc; // C2..B2 range
  const bassNotes: MidiNoteEvent[] = [];
  const effectiveBassSteps =
    genre === "psytrance" || genre === "psycho"
      ? Array.from({ length: 32 }, (_, s) => s).filter((s) => s % 4 !== 0)
      : bassSteps.length >= 6
        ? bassSteps
        : [0, 2, 3, 6, 8, 10, 11, 14, 16, 18, 19, 22, 24, 26, 27, 30];

  effectiveBassSteps.forEach((s, idx) => {
    const degree =
      s % 16 === 14
        ? intervals[1] ?? 1
        : s % 16 === 15
          ? intervals[2] ?? 3
          : genre === "acid" && idx % 5 === 2
            ? 12
            : 0;
    bassNotes.push({
      step: s,
      durationSteps: 1,
      midi: bassBase + degree,
      velocity: s % 4 === 2 ? 110 : 94,
    });
  });

  // Build musical Lead / Acid / Psy Squelch MIDI locked to detected lead onsets + scale contour
  const leadBase = 60 + rootPc;
  const leadNotes: MidiNoteEvent[] = [];
  const effectiveLeadSteps =
    leadSteps.length >= 4 ? leadSteps : [0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30];
  const motif = [0, 1, 2, 4, 2, 1, 5, 4];
  effectiveLeadSteps.forEach((s, i) => {
    const iv = intervals[(motif[i % motif.length] ?? 0) % intervals.length] ?? 0;
    leadNotes.push({
      step: s,
      durationSteps: i % 3 === 0 ? 2 : 1,
      midi: leadBase + iv,
      velocity: 88 + (i % 4) * 8,
    });
  });

  // Build Goa/Hypnotic Arp MIDI
  const arpBase = 60 + rootPc;
  const arpNotes: MidiNoteEvent[] = [];
  for (let s = 0; s < 32; s += 2) {
    const iv = intervals[(s / 2) % 5] ?? 0;
    const oct = s % 8 === 6 ? 12 : 0;
    arpNotes.push({ step: s, durationSteps: 1, midi: arpBase + iv + oct, velocity: 82 });
  }

  const rawTracks: MidiTrackSpec[] = [
    { name: "Club Drums", role: "drums", channel: 9, notes: drumNotes },
    { name: `${genre.toUpperCase()} Bass`, role: "bass", channel: 1, notes: bassNotes },
    { name: "Acid / Psy Lead", role: "lead", channel: 2, notes: leadNotes },
    { name: "Hypnotic Arp", role: "arp", channel: 3, notes: arpNotes },
  ];

  const tracks = rawTracks.map((t) => cleanMusicalTrack(t, rootPc, scale, 32));
  const title = `${genre.toUpperCase()} ${rootName} ${scale.replace("_", " ")} ${bpm}`;

  return {
    bpm,
    rootPc,
    rootName,
    scale,
    genre,
    moodSummary: `Detected ${bpm} BPM in ${rootName} ${scale.replace("_", " ")} (${genre.toUpperCase()}) with 4 isolated frequency stems and quantized musical MIDI.`,
    tracks,
    walzerCode: midiTracksToWalzer(bpm, title, tracks),
    padCodes: midiTracksToPadCodes(tracks),
    summaryForGemini: {
      bpm,
      root: rootName,
      scale,
      bandEnergy: {
        subKick: sub.energy,
        bass: bass.energy,
        lead: lead.energy,
        hats: hats.energy,
      },
      kickSteps: kickSteps.slice(0, 16),
      hatSteps: hatSteps.slice(0, 16),
      bassSteps: bassSteps.slice(0, 16),
      leadSteps: leadSteps.slice(0, 16),
    },
  };
}

/** Downsample & encode up to 10s of mono 16kHz 16-bit PCM WAV (~320 KB) for server-side Gemini multimodal listening */
export function encodeMonoWavBase64(buffer: AudioBuffer, maxSec = 10, targetRate = 16000): {
  audioBase64: string;
  mimeType: string;
} {
  const src = buffer.getChannelData(0);
  const srcRate = buffer.sampleRate;
  const maxSrcSamples = Math.min(src.length, Math.floor(srcRate * maxSec));
  const ratio = srcRate / targetRate;
  const outLen = Math.max(1, Math.floor(maxSrcSamples / ratio));

  const wavBytes = new ArrayBuffer(44 + outLen * 2);
  const view = new DataView(wavBytes);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + outLen * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // format 1
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, outLen * 2, true);

  let offset = 44;
  for (let i = 0; i < outLen; i++) {
    const sample = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)] ?? 0));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  // Convert ArrayBuffer to base64 in chunks
  const u8 = new Uint8Array(wavBytes);
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < u8.length; i += chunk) {
    binary += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return {
    audioBase64: btoa(binary),
    mimeType: "audio/wav",
  };
}
