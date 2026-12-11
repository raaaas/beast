import {
  midiToStrudelNote,
  type MidiNoteEvent,
  type MidiRole,
  type MidiTrackSpec,
} from "../audio/midiExport";
import {
  DAW_GROUP_COLORS,
  type GsBlock,
  type GsChannel,
  type GsEffect,
  type GsEffectType,
  type GsEnvelope,
  type GsKey,
  type GsLfo,
  type GsOscillator,
  type GsPattern,
  type GsSong,
  type GsSynth,
  type GsSynthFilter,
  type GsTrack,
} from "./types";

let idCounter = 1;

export function nextDawId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function snapBeat(beat: number, stepSize: number): number {
  const safeStep = stepSize > 0 ? stepSize : 0.25;
  return Math.round(beat / safeStep) * safeStep;
}

// ---- History (Undo / Redo) ----

export interface DawHistory {
  past: GsSong[];
  present: GsSong;
  future: GsSong[];
}

const MAX_HISTORY = 40;

export function createHistory(initial: GsSong): DawHistory {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(history: DawHistory, next: GsSong): DawHistory {
  if (next === history.present) return history;
  const past = [...history.past, history.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function replacePresent(history: DawHistory, next: GsSong): DawHistory {
  return { ...history, present: next };
}

export function undoHistory(history: DawHistory): DawHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory(history: DawHistory): DawHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0]!;
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: history.future.slice(1),
  };
}

// ---- Song & Transport ----

export function setSongBpm(song: GsSong, bpm: number): GsSong {
  return { ...song, bpm: clamp(Math.round(bpm * 10) / 10, 60, 200) };
}

export function setSongName(song: GsSong, name: string): GsSong {
  return { ...song, name: name.trim().slice(0, 64) || "Untitled Project" };
}

export function setSongDuration(song: GsSong, beats: number): GsSong {
  const duration = clamp(Math.round(beats / 4) * 4, 8, 128);
  const loopB = song.loopB !== null ? Math.min(song.loopB, duration) : null;
  const loopA = song.loopA !== null && loopB !== null ? Math.min(song.loopA, Math.max(0, loopB - 4)) : song.loopA;
  return { ...song, duration, loopA, loopB };
}

export function setSongLoop(song: GsSong, loopA: number | null, loopB: number | null): GsSong {
  if (loopA === null || loopB === null) {
    return { ...song, loopA: null, loopB: null };
  }
  const a = clamp(Math.floor(loopA), 0, song.duration - 4);
  const b = clamp(Math.ceil(loopB), a + 4, song.duration);
  return { ...song, loopA: a, loopB: b };
}

// ---- Tracks ----

export function addTrack(song: GsSong, name?: string): { song: GsSong; trackId: string } {
  const existing = Object.values(song.tracks);
  const order = existing.length;
  const trackId = nextDawId("tr");
  const color = DAW_GROUP_COLORS[order % DAW_GROUP_COLORS.length]!;
  const track: GsTrack = {
    id: trackId,
    name: name?.trim() || `Track ${order + 1}`,
    order,
    color,
    toggle: true,
  };
  return {
    song: { ...song, tracks: { ...song.tracks, [trackId]: track } },
    trackId,
  };
}

export function toggleTrackMute(song: GsSong, trackId: string): GsSong {
  const tr = song.tracks[trackId];
  if (!tr) return song;
  return {
    ...song,
    tracks: {
      ...song.tracks,
      [trackId]: { ...tr, toggle: !tr.toggle },
    },
  };
}

// ---- Blocks (Arrangement Timeline) ----

export function addBlock(
  song: GsSong,
  patternId: string,
  trackId: string,
  when: number,
  duration?: number,
): { song: GsSong; blockId: string } {
  const pat = song.patterns[patternId];
  if (!pat || !song.tracks[trackId]) return { song, blockId: "" };
  const blockId = nextDawId("blk");
  const dur = Math.max(1, duration ?? pat.duration);
  const snappedWhen = clamp(snapBeat(when, 1), 0, Math.max(0, song.duration - 1));
  const block: GsBlock = {
    id: blockId,
    patternId,
    trackId,
    when: snappedWhen,
    offset: 0,
    duration: Math.min(dur, Math.max(1, song.duration - snappedWhen)),
  };
  return {
    song: { ...song, blocks: { ...song.blocks, [blockId]: block } },
    blockId,
  };
}

export function moveBlock(song: GsSong, blockId: string, trackId: string, when: number): GsSong {
  const blk = song.blocks[blockId];
  if (!blk || !song.tracks[trackId]) return song;
  const snappedWhen = clamp(snapBeat(when, 1), 0, Math.max(0, song.duration - 1));
  return {
    ...song,
    blocks: {
      ...song.blocks,
      [blockId]: { ...blk, trackId, when: snappedWhen },
    },
  };
}

export function resizeBlock(song: GsSong, blockId: string, duration: number): GsSong {
  const blk = song.blocks[blockId];
  if (!blk) return song;
  const nextDur = clamp(snapBeat(duration, 1), 1, Math.max(1, song.duration - blk.when));
  return {
    ...song,
    blocks: {
      ...song.blocks,
      [blockId]: { ...blk, duration: nextDur },
    },
  };
}

export function deleteBlock(song: GsSong, blockId: string): GsSong {
  if (!song.blocks[blockId]) return song;
  const next = { ...song.blocks };
  delete next[blockId];
  return { ...song, blocks: next };
}

export function duplicateBlock(song: GsSong, blockId: string): { song: GsSong; blockId: string } {
  const blk = song.blocks[blockId];
  if (!blk) return { song, blockId: "" };
  const targetWhen = blk.when + blk.duration;
  const nextSong = targetWhen + blk.duration > song.duration
    ? setSongDuration(song, targetWhen + blk.duration)
    : song;
  return addBlock(nextSong, blk.patternId, blk.trackId, targetWhen, blk.duration);
}

// ---- Patterns & Piano Roll Keys ----

export function addPattern(
  song: GsSong,
  opts: { name?: string; type: "synth" | "drums"; synthId?: string; dest?: string; duration?: number },
): { song: GsSong; patternId: string } {
  const count = Object.keys(song.patterns).length;
  const patternId = nextDawId("pat");
  const firstSynth = Object.values(song.synths)[0];
  const synthId = opts.type === "drums" ? "drums" : opts.synthId ?? firstSynth?.id ?? "drums";
  const synth = song.synths[synthId];
  const dest =
    opts.dest ??
    (opts.type === "drums" ? (song.channels["ch-drums"] ? "ch-drums" : "main") : synth?.dest ?? "main");
  const color =
    opts.type === "drums"
      ? "#FF2E9A"
      : synth?.color ?? DAW_GROUP_COLORS[count % DAW_GROUP_COLORS.length]!;
  const pattern: GsPattern = {
    id: patternId,
    name: opts.name?.trim() || `${opts.type === "drums" ? "Drums" : "Pattern"} ${count + 1}`,
    type: opts.type,
    synthId,
    dest,
    duration: opts.duration ?? 4,
    color,
    keys: {},
  };
  return {
    song: { ...song, patterns: { ...song.patterns, [patternId]: pattern } },
    patternId,
  };
}

export function clonePattern(song: GsSong, patternId: string): { song: GsSong; patternId: string } {
  const src = song.patterns[patternId];
  if (!src) return { song, patternId: "" };
  const nextId = nextDawId("pat");
  const keys: Record<string, GsKey> = {};
  for (const k of Object.values(src.keys)) {
    const nkId = nextDawId("k");
    keys[nkId] = { ...k, id: nkId };
  }
  const cloned: GsPattern = {
    ...src,
    id: nextId,
    name: `${src.name.slice(0, 22)} (Copy)`,
    keys,
  };
  return {
    song: { ...song, patterns: { ...song.patterns, [nextId]: cloned } },
    patternId: nextId,
  };
}

export function deletePattern(song: GsSong, patternId: string): GsSong {
  if (!song.patterns[patternId] || Object.keys(song.patterns).length <= 1) return song;
  const patterns = { ...song.patterns };
  delete patterns[patternId];
  const blocks: Record<string, GsBlock> = {};
  for (const [id, blk] of Object.entries(song.blocks)) {
    if (blk.patternId !== patternId) blocks[id] = blk;
  }
  return { ...song, patterns, blocks };
}

export function updatePatternMeta(
  song: GsSong,
  patternId: string,
  patch: Partial<Pick<GsPattern, "name" | "duration" | "synthId" | "dest" | "color">>,
): GsSong {
  const pat = song.patterns[patternId];
  if (!pat) return song;
  const nextDuration = patch.duration !== undefined ? clamp(patch.duration, 4, 16) : pat.duration;
  // Filter keys if pattern shrank
  const keys: Record<string, GsKey> = {};
  for (const [id, k] of Object.entries(pat.keys)) {
    if (k.when < nextDuration) {
      keys[id] = { ...k, duration: Math.min(k.duration, nextDuration - k.when) };
    }
  }
  return {
    ...song,
    patterns: {
      ...song.patterns,
      [patternId]: { ...pat, ...patch, duration: nextDuration, keys },
    },
  };
}

export function upsertKey(
  song: GsSong,
  patternId: string,
  input: Omit<GsKey, "id" | "gain" | "pan" | "lowpass" | "highpass"> &
    Partial<Pick<GsKey, "id" | "gain" | "pan" | "lowpass" | "highpass">>,
): { song: GsSong; keyId: string } {
  const pat = song.patterns[patternId];
  if (!pat) return { song, keyId: "" };
  const when = clamp(Math.round(input.when * 16) / 16, 0, Math.max(0, pat.duration - 0.125));
  const duration = clamp(Math.round(input.duration * 16) / 16, 0.125, pat.duration - when);
  const keyId = input.id ?? nextDawId("k");
  const nextKey: GsKey = {
    id: keyId,
    key: clamp(Math.round(input.key), 24, 96),
    when,
    duration,
    gain: clamp(input.gain ?? 0.85, 0.05, 1),
    pan: clamp(input.pan ?? 0, -1, 1),
    lowpass: clamp(input.lowpass ?? 1, 0, 1),
    highpass: clamp(input.highpass ?? 0, 0, 1),
  };
  return {
    song: {
      ...song,
      patterns: {
        ...song.patterns,
        [patternId]: {
          ...pat,
          keys: { ...pat.keys, [keyId]: nextKey },
        },
      },
    },
    keyId,
  };
}

export function updateKey(
  song: GsSong,
  patternId: string,
  keyId: string,
  patch: Partial<Omit<GsKey, "id">>,
): GsSong {
  const pat = song.patterns[patternId];
  const existing = pat?.keys[keyId];
  if (!pat || !existing) return song;
  const when = patch.when !== undefined ? clamp(patch.when, 0, Math.max(0, pat.duration - 0.125)) : existing.when;
  const duration =
    patch.duration !== undefined
      ? clamp(patch.duration, 0.125, pat.duration - when)
      : Math.min(existing.duration, pat.duration - when);
  const updated: GsKey = {
    ...existing,
    ...patch,
    key: patch.key !== undefined ? clamp(Math.round(patch.key), 24, 96) : existing.key,
    when,
    duration,
    gain: patch.gain !== undefined ? clamp(patch.gain, 0.05, 1) : existing.gain,
    pan: patch.pan !== undefined ? clamp(patch.pan, -1, 1) : existing.pan,
    lowpass: patch.lowpass !== undefined ? clamp(patch.lowpass, 0, 1) : existing.lowpass,
    highpass: patch.highpass !== undefined ? clamp(patch.highpass, 0, 1) : existing.highpass,
  };
  return {
    ...song,
    patterns: {
      ...song.patterns,
      [patternId]: {
        ...pat,
        keys: { ...pat.keys, [keyId]: updated },
      },
    },
  };
}

export function deleteKey(song: GsSong, patternId: string, keyId: string): GsSong {
  const pat = song.patterns[patternId];
  if (!pat || !pat.keys[keyId]) return song;
  const keys = { ...pat.keys };
  delete keys[keyId];
  return {
    ...song,
    patterns: {
      ...song.patterns,
      [patternId]: { ...pat, keys },
    },
  };
}

export function clearPatternKeys(song: GsSong, patternId: string): GsSong {
  const pat = song.patterns[patternId];
  if (!pat) return song;
  return {
    ...song,
    patterns: {
      ...song.patterns,
      [patternId]: { ...pat, keys: {} },
    },
  };
}

// ---- Synths ----

export function addSynth(song: GsSong, name?: string): { song: GsSong; synthId: string } {
  const count = Object.keys(song.synths).length;
  const synthId = nextDawId("syn");
  const color = DAW_GROUP_COLORS[(count + 2) % DAW_GROUP_COLORS.length]!;
  const synth: GsSynth = {
    id: synthId,
    name: name?.trim() || `Synth ${count + 1}`,
    dest: "main",
    color,
    oscillators: [
      { id: nextDawId("osc"), order: 0, type: "sawtooth", detune: 0, fine: 0, pan: 0, gain: 0.8 },
    ],
    env: { attack: 0.01, decay: 0.24, sustain: 0.4, release: 0.2 },
    filter: { cutoff: 2000, resonance: 3.5, envMod: 0.5 },
    lfo: { toggle: false, type: "sine", rate: 2, amp: 0.25, target: "cutoff" },
  };
  return {
    song: { ...song, synths: { ...song.synths, [synthId]: synth } },
    synthId,
  };
}

export function updateSynthMeta(
  song: GsSong,
  synthId: string,
  patch: Partial<Pick<GsSynth, "name" | "dest" | "color">>,
): GsSong {
  const syn = song.synths[synthId];
  if (!syn) return song;
  return {
    ...song,
    synths: { ...song.synths, [synthId]: { ...syn, ...patch } },
  };
}

export function addOscillator(song: GsSong, synthId: string): GsSong {
  const syn = song.synths[synthId];
  if (!syn || syn.oscillators.length >= 4) return song;
  const osc: GsOscillator = {
    id: nextDawId("osc"),
    order: syn.oscillators.length,
    type: "triangle",
    detune: 0,
    fine: syn.oscillators.length % 2 === 0 ? -7 : 7,
    pan: 0,
    gain: 0.6,
  };
  return {
    ...song,
    synths: {
      ...song.synths,
      [synthId]: { ...syn, oscillators: [...syn.oscillators, osc] },
    },
  };
}

export function updateOscillator(
  song: GsSong,
  synthId: string,
  oscId: string,
  patch: Partial<Omit<GsOscillator, "id">>,
): GsSong {
  const syn = song.synths[synthId];
  if (!syn) return song;
  const oscillators = syn.oscillators.map((osc) =>
    osc.id === oscId
      ? {
          ...osc,
          ...patch,
          detune: patch.detune !== undefined ? clamp(Math.round(patch.detune), -24, 24) : osc.detune,
          fine: patch.fine !== undefined ? clamp(Math.round(patch.fine), -50, 50) : osc.fine,
          pan: patch.pan !== undefined ? clamp(patch.pan, -1, 1) : osc.pan,
          gain: patch.gain !== undefined ? clamp(patch.gain, 0, 1) : osc.gain,
        }
      : osc,
  );
  return {
    ...song,
    synths: { ...song.synths, [synthId]: { ...syn, oscillators } },
  };
}

export function removeOscillator(song: GsSong, synthId: string, oscId: string): GsSong {
  const syn = song.synths[synthId];
  if (!syn || syn.oscillators.length <= 1) return song;
  return {
    ...song,
    synths: {
      ...song.synths,
      [synthId]: {
        ...syn,
        oscillators: syn.oscillators.filter((o) => o.id !== oscId),
      },
    },
  };
}

export function updateSynthEnv(song: GsSong, synthId: string, patch: Partial<GsEnvelope>): GsSong {
  const syn = song.synths[synthId];
  if (!syn) return song;
  return {
    ...song,
    synths: {
      ...song.synths,
      [synthId]: {
        ...syn,
        env: {
          attack: patch.attack !== undefined ? clamp(patch.attack, 0.002, 2) : syn.env.attack,
          decay: patch.decay !== undefined ? clamp(patch.decay, 0.01, 2) : syn.env.decay,
          sustain: patch.sustain !== undefined ? clamp(patch.sustain, 0, 1) : syn.env.sustain,
          release: patch.release !== undefined ? clamp(patch.release, 0.01, 3) : syn.env.release,
        },
      },
    },
  };
}

export function updateSynthFilter(song: GsSong, synthId: string, patch: Partial<GsSynthFilter>): GsSong {
  const syn = song.synths[synthId];
  if (!syn) return song;
  return {
    ...song,
    synths: {
      ...song.synths,
      [synthId]: {
        ...syn,
        filter: {
          cutoff: patch.cutoff !== undefined ? clamp(patch.cutoff, 80, 18000) : syn.filter.cutoff,
          resonance: patch.resonance !== undefined ? clamp(patch.resonance, 0.5, 20) : syn.filter.resonance,
          envMod: patch.envMod !== undefined ? clamp(patch.envMod, 0, 1) : syn.filter.envMod,
        },
      },
    },
  };
}

export function updateSynthLfo(song: GsSong, synthId: string, patch: Partial<GsLfo>): GsSong {
  const syn = song.synths[synthId];
  if (!syn) return song;
  return {
    ...song,
    synths: {
      ...song.synths,
      [synthId]: {
        ...syn,
        lfo: {
          ...syn.lfo,
          ...patch,
          rate: patch.rate !== undefined ? clamp(patch.rate, 0.1, 20) : syn.lfo.rate,
          amp: patch.amp !== undefined ? clamp(patch.amp, 0, 1) : syn.lfo.amp,
        },
      },
    },
  };
}

// ---- Channels & Audio Effects ----

export function addChannel(song: GsSong, name?: string): { song: GsSong; channelId: string } {
  const count = Object.keys(song.channels).length;
  const channelId = nextDawId("ch");
  const color = DAW_GROUP_COLORS[count % DAW_GROUP_COLORS.length]!;
  const channel: GsChannel = {
    id: channelId,
    name: name?.trim() || `Bus ${count}`,
    order: count,
    color,
    gain: 0.8,
    pan: 0,
    toggle: true,
    solo: false,
    dest: "main",
  };
  return {
    song: { ...song, channels: { ...song.channels, [channelId]: channel } },
    channelId,
  };
}

export function updateChannel(
  song: GsSong,
  channelId: string,
  patch: Partial<Pick<GsChannel, "name" | "gain" | "pan" | "toggle" | "solo">>,
): GsSong {
  const ch = song.channels[channelId];
  if (!ch) return song;
  return {
    ...song,
    channels: {
      ...song.channels,
      [channelId]: {
        ...ch,
        ...patch,
        gain: patch.gain !== undefined ? clamp(patch.gain, 0, 1.25) : ch.gain,
        pan: patch.pan !== undefined ? clamp(patch.pan, -1, 1) : ch.pan,
      },
    },
  };
}

export function addEffect(
  song: GsSong,
  channelId: string,
  type: GsEffectType,
): { song: GsSong; effectId: string } {
  if (!song.channels[channelId]) return { song, effectId: "" };
  const existing = Object.values(song.effects).filter((e) => e.dest === channelId);
  const effectId = nextDawId("fx");
  const defaultData: GsEffect["data"] =
    type === "filter"
      ? { filterType: "lowpass", frequency: 2400, Q: 2.2, gain: 0, mix: 1 }
      : type === "delay"
        ? { delayTime: 0.32, feedback: 0.35, mix: 0.3 }
        : type === "reverb"
          ? { decay: 2.2, mix: 0.35 }
          : { drive: 0.4, mix: 0.5 };
  const fx: GsEffect = {
    id: effectId,
    dest: channelId,
    order: existing.length,
    type,
    toggle: true,
    data: defaultData,
  };
  return {
    song: { ...song, effects: { ...song.effects, [effectId]: fx } },
    effectId,
  };
}

export function updateEffect(
  song: GsSong,
  effectId: string,
  patch: { toggle?: boolean; data?: Partial<GsEffect["data"]> },
): GsSong {
  const fx = song.effects[effectId];
  if (!fx) return song;
  return {
    ...song,
    effects: {
      ...song.effects,
      [effectId]: {
        ...fx,
        toggle: patch.toggle !== undefined ? patch.toggle : fx.toggle,
        data: patch.data ? { ...fx.data, ...patch.data } : fx.data,
      },
    },
  };
}

export function removeEffect(song: GsSong, effectId: string): GsSong {
  if (!song.effects[effectId]) return song;
  const effects = { ...song.effects };
  delete effects[effectId];
  return { ...song, effects };
}

// ---- .gs Serialization & Import ----

export function serializeGsSong(song: GsSong): string {
  return JSON.stringify(song, null, 2);
}

export function parseGsSong(rawJson: string): GsSong {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Invalid .gs JSON file.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("GridSound project must be a JSON object.");
  }
  const obj = parsed as Partial<GsSong>;
  if (typeof obj.bpm !== "number" || !Number.isFinite(obj.bpm)) {
    throw new Error("Missing or invalid BPM in .gs file.");
  }
  if (!obj.channels || typeof obj.channels !== "object" || !obj.channels.main) {
    throw new Error("Missing master channel ('main') in .gs file.");
  }
  if (!obj.patterns || typeof obj.patterns !== "object" || Object.keys(obj.patterns).length === 0) {
    throw new Error("Project must contain at least one pattern.");
  }
  if (!obj.tracks || typeof obj.tracks !== "object" || Object.keys(obj.tracks).length === 0) {
    throw new Error("Project must contain at least one track.");
  }
  return {
    format: "gridsound-beast",
    version: 1,
    id: typeof obj.id === "string" && obj.id ? obj.id : nextDawId("gs"),
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : "Imported GridSound Song",
    bpm: clamp(obj.bpm, 60, 200),
    beatsPerMeasure: typeof obj.beatsPerMeasure === "number" ? clamp(obj.beatsPerMeasure, 2, 8) : 4,
    stepsPerBeat: typeof obj.stepsPerBeat === "number" ? clamp(obj.stepsPerBeat, 2, 8) : 4,
    duration: typeof obj.duration === "number" ? clamp(obj.duration, 4, 128) : 32,
    loopA: typeof obj.loopA === "number" ? obj.loopA : null,
    loopB: typeof obj.loopB === "number" ? obj.loopB : null,
    sections: Array.isArray(obj.sections) ? obj.sections : undefined,
    synths: obj.synths && typeof obj.synths === "object" ? obj.synths : {},
    channels: obj.channels,
    effects: obj.effects && typeof obj.effects === "object" ? obj.effects : {},
    patterns: obj.patterns,
    tracks: obj.tracks,
    blocks: obj.blocks && typeof obj.blocks === "object" ? obj.blocks : {},
  };
}

// ---- BEAST Bridges: Walzer 3D Studio + Standard MIDI Export ----

function drumMidiToStrudel(midi: number): string {
  if (midi <= 37) return "bd";
  if (midi === 38) return "sd";
  if (midi === 39) return "cp";
  if (midi === 42) return "hh";
  if (midi === 45) return "lt";
  if (midi === 46) return "oh";
  if (midi === 49) return "rim";
  return "cr";
}

function sanitizeTrackLabel(name: string, idx: number): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean && /^[a-z]/.test(clean) ? clean.slice(0, 14) : `track_${idx + 1}`;
}

/** Compile a GridSound DAW song arrangement directly into BEAST Walzer multi-track code. */
export function dawSongToWalzer(song: GsSong): string {
  const totalBars = Math.max(1, Math.ceil(song.duration / song.beatsPerMeasure));
  const lines: string[] = [
    `// song: ${song.name} · ${totalBars} bars (from GridSound DAW)`,
    `setcpm(${Math.round(song.bpm)} / 4)`,
    "",
  ];

  const orderedTracks = Object.values(song.tracks).sort((a, b) => a.order - b.order);
  const usedNames = new Set<string>();

  orderedTracks.forEach((track, idx) => {
    const blocks = Object.values(song.blocks)
      .filter((b) => b.trackId === track.id)
      .sort((a, b) => a.when - b.when);
    if (blocks.length === 0) return;

    const firstBlock = blocks[0]!;
    const pat = song.patterns[firstBlock.patternId];
    if (!pat) return;

    const startBar = Math.floor(firstBlock.when / song.beatsPerMeasure) + 1;
    const lastEnd = Math.max(...blocks.map((b) => b.when + b.duration));
    const endBar = Math.min(totalBars, Math.max(startBar, Math.ceil(lastEnd / song.beatsPerMeasure)));

    let label = sanitizeTrackLabel(track.name, idx);
    while (usedNames.has(label)) label = `${label}_${idx + 1}`;
    usedNames.add(label);

    const steps = 16;
    const slots = Array<string>(steps).fill("~");
    for (const k of Object.values(pat.keys)) {
      const stepIdx = Math.floor(k.when * 4) % steps;
      if (stepIdx < 0 || stepIdx >= steps) continue;
      if (pat.type === "drums") {
        const sym = drumMidiToStrudel(k.key);
        slots[stepIdx] = slots[stepIdx] === "~" ? sym : `[${slots[stepIdx]},${sym}]`;
      } else {
        slots[stepIdx] = midiToStrudelNote(k.key);
      }
    }

    const ch = song.channels[pat.dest];
    const gain = (ch ? ch.gain : 0.8).toFixed(2);
    const muteSuffix = track.toggle === false || ch?.toggle === false ? " // muted" : "";

    if (pat.type === "drums") {
      lines.push(
        `${label}: s("${slots.join(" ")}").gain(${gain}).during("${startBar}-${endBar}")${muteSuffix}`,
      );
    } else {
      const syn = song.synths[pat.synthId];
      const wave = syn?.oscillators[0]?.type ?? "sawtooth";
      const lpf = Math.round(syn?.filter.cutoff ?? 1600);
      const lpq = Number((syn?.filter.resonance ?? 4).toFixed(1));
      const fxList = Object.values(song.effects).filter((e) => e.dest === pat.dest && e.toggle);
      const delayFx = fxList.find((e) => e.type === "delay");
      const reverbFx = fxList.find((e) => e.type === "reverb");
      const distFx = fxList.find((e) => e.type === "distortion");
      const extras = [
        distFx ? `.distort(${(distFx.data.drive ?? 0.3).toFixed(2)})` : "",
        delayFx ? `.delay(${(delayFx.data.mix ?? 0.3).toFixed(2)})` : "",
        reverbFx ? `.room(${(reverbFx.data.mix ?? 0.35).toFixed(2)})` : "",
      ].join("");
      lines.push(
        `${label}: note("${slots.join(" ")}").s("${wave}").lpf(${lpf}).lpq(${lpq})${extras}.gain(${gain}).during("${startBar}-${endBar}")${muteSuffix}`,
      );
    }
  });

  if (lines.length === 3) {
    lines.push(`lead: note("f3 ~ g#3 c4").s("sawtooth").lpf(1600).gain(0.7).during("1-${totalBars}")`);
  }
  return lines.join("\n");
}

/** Convert a GridSound DAW song arrangement into Standard MIDI track specs for .mid export. */
export function dawSongToMidiSpecs(song: GsSong): MidiTrackSpec[] {
  const orderedTracks = Object.values(song.tracks).sort((a, b) => a.order - b.order);
  const specs: MidiTrackSpec[] = [];
  let melodicCh = 0;

  for (const track of orderedTracks) {
    if (!track.toggle) continue;
    const blocks = Object.values(song.blocks)
      .filter((b) => b.trackId === track.id)
      .sort((a, b) => a.when - b.when);
    if (blocks.length === 0) continue;

    const firstPat = song.patterns[blocks[0]!.patternId];
    const isDrums = firstPat?.type === "drums";
    const notes: MidiNoteEvent[] = [];

    for (const blk of blocks) {
      const pat = song.patterns[blk.patternId];
      if (!pat || pat.duration <= 0) continue;
      for (let loopOffset = 0; loopOffset < blk.duration; loopOffset += pat.duration) {
        for (const k of Object.values(pat.keys)) {
          const localBeat = loopOffset + k.when - blk.offset;
          if (localBeat < 0 || localBeat >= blk.duration) continue;
          const absBeat = blk.when + localBeat;
          notes.push({
            step: Math.round(absBeat * 4),
            durationSteps: Math.max(1, Math.round(k.duration * 4)),
            midi: k.key,
            velocity: clamp(Math.round(k.gain * 127), 1, 127),
          });
        }
      }
    }

    if (notes.length === 0) continue;
    const role: MidiRole = isDrums
      ? "drums"
      : track.name.toLowerCase().includes("bass")
        ? "bass"
        : track.name.toLowerCase().includes("pad")
          ? "arp"
          : "lead";
    const channel = isDrums ? 9 : melodicCh === 9 ? ++melodicCh : melodicCh++;
    specs.push({ name: track.name, role, channel: channel % 16, notes });
  }

  return specs;
}
