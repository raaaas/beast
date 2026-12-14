import type { GsKey, GsSong } from "./types";

function makeKeys(
  prefix: string,
  entries: Array<{
    key: number;
    when: number;
    duration?: number;
    gain?: number;
    pan?: number;
    lowpass?: number;
    highpass?: number;
  }>,
): Record<string, GsKey> {
  const out: Record<string, GsKey> = {};
  entries.forEach((e, idx) => {
    const id = `${prefix}-k${idx}`;
    out[id] = {
      id,
      key: e.key,
      when: e.when,
      duration: e.duration ?? 0.25,
      gain: e.gain ?? 0.85,
      pan: e.pan ?? 0,
      lowpass: e.lowpass ?? 1,
      highpass: e.highpass ?? 0,
    };
  });
  return out;
}

export function createBerlinMidnightSong(): GsSong {
  return {
    format: "gridsound-beast",
    version: 1,
    id: "gs-berlin-136",
    name: "Midnight Grid (Berlin 136)",
    bpm: 136,
    beatsPerMeasure: 4,
    stepsPerBeat: 4,
    duration: 32, // 8 bars
    loopA: 0,
    loopB: 32,
    channels: {
      main: {
        id: "main",
        name: "Master",
        order: 0,
        color: "#B6FF3B",
        gain: 0.9,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "",
      },
      "ch-drums": {
        id: "ch-drums",
        name: "Drums",
        order: 1,
        color: "#FF2E9A",
        gain: 0.92,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-bass": {
        id: "ch-bass",
        name: "Acid Bass",
        order: 2,
        color: "#B6FF3B",
        gain: 0.84,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-lead": {
        id: "ch-lead",
        name: "Poly Lead",
        order: 3,
        color: "#22E4FF",
        gain: 0.72,
        pan: 0.08,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-pad": {
        id: "ch-pad",
        name: "Glass Pad",
        order: 4,
        color: "#9B6BFF",
        gain: 0.65,
        pan: -0.08,
        toggle: true,
        solo: false,
        dest: "main",
      },
    },
    effects: {
      "fx-bass-drive": {
        id: "fx-bass-drive",
        dest: "ch-bass",
        order: 0,
        type: "distortion",
        toggle: true,
        data: { drive: 0.35, mix: 0.45 },
      },
      "fx-lead-delay": {
        id: "fx-lead-delay",
        dest: "ch-lead",
        order: 0,
        type: "delay",
        toggle: true,
        data: { delayTime: 0.33, feedback: 0.38, mix: 0.32 },
      },
      "fx-pad-reverb": {
        id: "fx-pad-reverb",
        dest: "ch-pad",
        order: 0,
        type: "reverb",
        toggle: true,
        data: { decay: 2.6, mix: 0.48 },
      },
      "fx-main-filter": {
        id: "fx-main-filter",
        dest: "main",
        order: 0,
        type: "filter",
        toggle: false,
        data: { filterType: "lowpass", frequency: 14000, Q: 1.2, gain: 0, mix: 1 },
      },
    },
    synths: {
      "syn-bass": {
        id: "syn-bass",
        name: "Acid 303 Bass",
        dest: "ch-bass",
        color: "#B6FF3B",
        oscillators: [
          { id: "osc-b1", order: 0, type: "sawtooth", detune: 0, fine: 0, pan: 0, gain: 0.85 },
          { id: "osc-b2", order: 1, type: "square", detune: -12, fine: -6, pan: 0, gain: 0.45 },
        ],
        env: { attack: 0.005, decay: 0.18, sustain: 0.25, release: 0.09 },
        filter: { cutoff: 580, resonance: 10.5, envMod: 0.78 },
        lfo: { toggle: false, type: "sine", rate: 1.5, amp: 0.25, target: "cutoff" },
      },
      "syn-lead": {
        id: "syn-lead",
        name: "Poly Lead",
        dest: "ch-lead",
        color: "#22E4FF",
        oscillators: [
          { id: "osc-l1", order: 0, type: "sawtooth", detune: 0, fine: -9, pan: -0.35, gain: 0.72 },
          { id: "osc-l2", order: 1, type: "sawtooth", detune: 0, fine: 9, pan: 0.35, gain: 0.72 },
          { id: "osc-l3", order: 2, type: "triangle", detune: 12, fine: 0, pan: 0, gain: 0.32 },
        ],
        env: { attack: 0.01, decay: 0.26, sustain: 0.35, release: 0.22 },
        filter: { cutoff: 1850, resonance: 5.5, envMod: 0.55 },
        lfo: { toggle: true, type: "triangle", rate: 2.2, amp: 0.28, target: "cutoff" },
      },
      "syn-pad": {
        id: "syn-pad",
        name: "Glass Pad",
        dest: "ch-pad",
        color: "#9B6BFF",
        oscillators: [
          { id: "osc-p1", order: 0, type: "triangle", detune: 0, fine: -7, pan: -0.5, gain: 0.68 },
          { id: "osc-p2", order: 1, type: "sine", detune: 7, fine: 7, pan: 0.5, gain: 0.52 },
        ],
        env: { attack: 0.24, decay: 0.55, sustain: 0.72, release: 0.85 },
        filter: { cutoff: 2600, resonance: 1.8, envMod: 0.25 },
        lfo: { toggle: true, type: "sine", rate: 0.6, amp: 0.2, target: "cutoff" },
      },
    },
    patterns: {
      "pat-drums-a": {
        id: "pat-drums-a",
        name: "Beat A — 909 Drive",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("da", [
          { key: 36, when: 0, gain: 1.0 },
          { key: 36, when: 1, gain: 0.98 },
          { key: 36, when: 2, gain: 1.0 },
          { key: 36, when: 3, gain: 0.98 },
          { key: 39, when: 1, gain: 0.82 },
          { key: 39, when: 3, gain: 0.86 },
          { key: 42, when: 0, gain: 0.45, pan: -0.2 },
          { key: 42, when: 0.5, gain: 0.72, pan: 0.2 },
          { key: 42, when: 1, gain: 0.45, pan: -0.2 },
          { key: 42, when: 1.5, gain: 0.72, pan: 0.2 },
          { key: 42, when: 2, gain: 0.45, pan: -0.2 },
          { key: 42, when: 2.5, gain: 0.72, pan: 0.2 },
          { key: 42, when: 3, gain: 0.45, pan: -0.2 },
          { key: 42, when: 3.5, gain: 0.78, pan: 0.2 },
          { key: 46, when: 0.5, gain: 0.62, pan: 0.3 },
          { key: 46, when: 2.5, gain: 0.65, pan: -0.3 },
          { key: 49, when: 1.75, gain: 0.52, pan: -0.35 },
          { key: 49, when: 3.75, gain: 0.58, pan: 0.35 },
        ]),
      },
      "pat-drums-b": {
        id: "pat-drums-b",
        name: "Beat B — Fill & Roll",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("db", [
          { key: 36, when: 0, gain: 1.0 },
          { key: 36, when: 1, gain: 0.98 },
          { key: 36, when: 2, gain: 1.0 },
          { key: 36, when: 3.5, gain: 0.88 },
          { key: 38, when: 1, gain: 0.85 },
          { key: 38, when: 3, gain: 0.88 },
          { key: 38, when: 3.25, gain: 0.65 },
          { key: 38, when: 3.5, gain: 0.78 },
          { key: 38, when: 3.75, gain: 0.92 },
          { key: 45, when: 2.5, gain: 0.75, pan: -0.25 },
          { key: 45, when: 2.75, gain: 0.82, pan: 0.25 },
          { key: 51, when: 0.5, gain: 0.55 },
          { key: 51, when: 1.5, gain: 0.55 },
          { key: 51, when: 2.5, gain: 0.55 },
        ]),
      },
      "pat-bass": {
        id: "pat-bass",
        name: "Rolling Acid 303",
        type: "synth",
        synthId: "syn-bass",
        dest: "ch-bass",
        duration: 4,
        color: "#B6FF3B",
        keys: makeKeys("bs", [
          { key: 41, when: 0.25, duration: 0.25, gain: 0.72, lowpass: 0.65 },
          { key: 41, when: 0.5, duration: 0.25, gain: 0.92, lowpass: 0.95 },
          { key: 41, when: 0.75, duration: 0.25, gain: 0.78, lowpass: 0.7 },
          { key: 41, when: 1.25, duration: 0.25, gain: 0.74, lowpass: 0.65 },
          { key: 44, when: 1.5, duration: 0.25, gain: 0.95, lowpass: 1.0 },
          { key: 41, when: 1.75, duration: 0.25, gain: 0.76, lowpass: 0.72 },
          { key: 41, when: 2.25, duration: 0.25, gain: 0.74, lowpass: 0.68 },
          { key: 48, when: 2.5, duration: 0.25, gain: 0.96, lowpass: 1.0 },
          { key: 44, when: 2.75, duration: 0.25, gain: 0.8, lowpass: 0.8 },
          { key: 41, when: 3.25, duration: 0.25, gain: 0.74, lowpass: 0.7 },
          { key: 42, when: 3.5, duration: 0.25, gain: 0.92, lowpass: 0.92 },
          { key: 39, when: 3.75, duration: 0.25, gain: 0.84, lowpass: 0.82 },
        ]),
      },
      "pat-lead": {
        id: "pat-lead",
        name: "Hypnotic Arp Hook",
        type: "synth",
        synthId: "syn-lead",
        dest: "ch-lead",
        duration: 8,
        color: "#22E4FF",
        keys: makeKeys("ld", [
          { key: 65, when: 0, duration: 0.5, gain: 0.84, pan: -0.25 },
          { key: 68, when: 0.75, duration: 0.5, gain: 0.78, pan: 0.25 },
          { key: 72, when: 1.5, duration: 0.5, gain: 0.9, pan: -0.2 },
          { key: 66, when: 2.5, duration: 0.5, gain: 0.82, pan: 0.3 },
          { key: 65, when: 3.25, duration: 0.75, gain: 0.74, pan: 0 },
          { key: 72, when: 4, duration: 0.5, gain: 0.88, pan: -0.3 },
          { key: 75, when: 4.75, duration: 0.5, gain: 0.92, pan: 0.3 },
          { key: 72, when: 5.5, duration: 0.5, gain: 0.8, pan: -0.15 },
          { key: 68, when: 6.25, duration: 0.5, gain: 0.85, pan: 0.15 },
          { key: 66, when: 7, duration: 0.75, gain: 0.76, pan: 0 },
        ]),
      },
      "pat-pad": {
        id: "pat-pad",
        name: "F Phrygian Pad",
        type: "synth",
        synthId: "syn-pad",
        dest: "ch-pad",
        duration: 8,
        color: "#9B6BFF",
        keys: makeKeys("pd", [
          { key: 53, when: 0, duration: 4, gain: 0.62, pan: -0.3 },
          { key: 56, when: 0, duration: 4, gain: 0.58, pan: 0.25 },
          { key: 60, when: 0, duration: 4, gain: 0.6, pan: 0 },
          { key: 54, when: 4, duration: 4, gain: 0.62, pan: -0.25 },
          { key: 58, when: 4, duration: 4, gain: 0.58, pan: 0.3 },
          { key: 61, when: 4, duration: 4, gain: 0.6, pan: 0 },
        ]),
      },
    },
    tracks: {
      "tr-1": { id: "tr-1", name: "Drums", order: 0, color: "#FF2E9A", toggle: true },
      "tr-2": { id: "tr-2", name: "Acid Bass", order: 1, color: "#B6FF3B", toggle: true },
      "tr-3": { id: "tr-3", name: "Poly Lead", order: 2, color: "#22E4FF", toggle: true },
      "tr-4": { id: "tr-4", name: "Glass Pad", order: 3, color: "#9B6BFF", toggle: true },
    },
    blocks: {
      "blk-1": { id: "blk-1", patternId: "pat-drums-a", trackId: "tr-1", when: 0, offset: 0, duration: 4 },
      "blk-2": { id: "blk-2", patternId: "pat-drums-a", trackId: "tr-1", when: 4, offset: 0, duration: 4 },
      "blk-3": { id: "blk-3", patternId: "pat-drums-a", trackId: "tr-1", when: 8, offset: 0, duration: 4 },
      "blk-4": { id: "blk-4", patternId: "pat-drums-b", trackId: "tr-1", when: 12, offset: 0, duration: 4 },
      "blk-5": { id: "blk-5", patternId: "pat-drums-a", trackId: "tr-1", when: 16, offset: 0, duration: 4 },
      "blk-6": { id: "blk-6", patternId: "pat-drums-a", trackId: "tr-1", when: 20, offset: 0, duration: 4 },
      "blk-7": { id: "blk-7", patternId: "pat-drums-a", trackId: "tr-1", when: 24, offset: 0, duration: 4 },
      "blk-8": { id: "blk-8", patternId: "pat-drums-b", trackId: "tr-1", when: 28, offset: 0, duration: 4 },

      "blk-9": { id: "blk-9", patternId: "pat-bass", trackId: "tr-2", when: 0, offset: 0, duration: 4 },
      "blk-10": { id: "blk-10", patternId: "pat-bass", trackId: "tr-2", when: 4, offset: 0, duration: 4 },
      "blk-11": { id: "blk-11", patternId: "pat-bass", trackId: "tr-2", when: 8, offset: 0, duration: 4 },
      "blk-12": { id: "blk-12", patternId: "pat-bass", trackId: "tr-2", when: 12, offset: 0, duration: 4 },
      "blk-13": { id: "blk-13", patternId: "pat-bass", trackId: "tr-2", when: 16, offset: 0, duration: 4 },
      "blk-14": { id: "blk-14", patternId: "pat-bass", trackId: "tr-2", when: 20, offset: 0, duration: 4 },
      "blk-15": { id: "blk-15", patternId: "pat-bass", trackId: "tr-2", when: 24, offset: 0, duration: 4 },
      "blk-16": { id: "blk-16", patternId: "pat-bass", trackId: "tr-2", when: 28, offset: 0, duration: 4 },

      "blk-17": { id: "blk-17", patternId: "pat-lead", trackId: "tr-3", when: 8, offset: 0, duration: 8 },
      "blk-18": { id: "blk-18", patternId: "pat-lead", trackId: "tr-3", when: 16, offset: 0, duration: 8 },
      "blk-19": { id: "blk-19", patternId: "pat-lead", trackId: "tr-3", when: 24, offset: 0, duration: 8 },

      "blk-20": { id: "blk-20", patternId: "pat-pad", trackId: "tr-4", when: 16, offset: 0, duration: 8 },
      "blk-21": { id: "blk-21", patternId: "pat-pad", trackId: "tr-4", when: 24, offset: 0, duration: 8 },
    },
  };
}

export function createGoaPsytranceSong(): GsSong {
  const base = createBerlinMidnightSong();
  base.id = "gs-goa-142";
  base.name = "Goa Psytrance (142)";
  base.bpm = 142;

  // Tight K-B-B-B rolling psy bass on F#1 (42)
  base.patterns["pat-bass"] = {
    ...base.patterns["pat-bass"]!,
    name: "Psy K-B-B-B Roll",
    keys: makeKeys("psybs", [
      { key: 42, when: 0.25, duration: 0.22, gain: 0.84, lowpass: 0.8 },
      { key: 42, when: 0.5, duration: 0.22, gain: 0.96, lowpass: 0.95 },
      { key: 42, when: 0.75, duration: 0.22, gain: 0.86, lowpass: 0.82 },
      { key: 42, when: 1.25, duration: 0.22, gain: 0.84, lowpass: 0.8 },
      { key: 42, when: 1.5, duration: 0.22, gain: 0.96, lowpass: 0.95 },
      { key: 42, when: 1.75, duration: 0.22, gain: 0.86, lowpass: 0.82 },
      { key: 42, when: 2.25, duration: 0.22, gain: 0.84, lowpass: 0.8 },
      { key: 45, when: 2.5, duration: 0.22, gain: 0.98, lowpass: 1.0 },
      { key: 42, when: 2.75, duration: 0.22, gain: 0.86, lowpass: 0.85 },
      { key: 42, when: 3.25, duration: 0.22, gain: 0.84, lowpass: 0.8 },
      { key: 43, when: 3.5, duration: 0.22, gain: 0.95, lowpass: 0.95 },
      { key: 49, when: 3.75, duration: 0.22, gain: 0.9, lowpass: 0.92 },
    ]),
  };

  base.patterns["pat-lead"] = {
    ...base.patterns["pat-lead"]!,
    name: "Goa Acid Squelch",
    keys: makeKeys("psyld", [
      { key: 66, when: 0, duration: 0.25, gain: 0.88, pan: -0.4, lowpass: 0.95 },
      { key: 67, when: 0.5, duration: 0.25, gain: 0.92, pan: 0.4, lowpass: 1.0 },
      { key: 70, when: 1, duration: 0.25, gain: 0.85, pan: -0.35, lowpass: 0.88 },
      { key: 73, when: 1.5, duration: 0.5, gain: 0.96, pan: 0.35, lowpass: 1.0 },
      { key: 70, when: 2.25, duration: 0.25, gain: 0.8, pan: -0.2 },
      { key: 67, when: 2.75, duration: 0.25, gain: 0.84, pan: 0.2 },
      { key: 66, when: 3.5, duration: 0.5, gain: 0.9, pan: 0 },
      { key: 73, when: 4, duration: 0.25, gain: 0.9, pan: -0.45 },
      { key: 74, when: 4.5, duration: 0.25, gain: 0.95, pan: 0.45 },
      { key: 78, when: 5, duration: 0.5, gain: 1.0, pan: 0 },
      { key: 73, when: 6, duration: 0.25, gain: 0.85, pan: -0.3 },
      { key: 70, when: 6.5, duration: 0.25, gain: 0.82, pan: 0.3 },
      { key: 67, when: 7.25, duration: 0.5, gain: 0.88, pan: 0 },
    ]),
  };

  base.synths["syn-lead"]!.filter.resonance = 13.5;
  base.synths["syn-lead"]!.lfo = { toggle: true, type: "sawtooth", rate: 4.5, amp: 0.42, target: "cutoff" };
  return base;
}

export function createMinimalDubSong(): GsSong {
  const base = createBerlinMidnightSong();
  base.id = "gs-dub-124";
  base.name = "Minimal Dub (124)";
  base.bpm = 124;

  base.patterns["pat-bass"] = {
    ...base.patterns["pat-bass"]!,
    name: "Deep Sub Pulse",
    keys: makeKeys("dubbs", [
      { key: 38, when: 0.5, duration: 0.75, gain: 0.9, lowpass: 0.55 },
      { key: 38, when: 1.75, duration: 0.5, gain: 0.78, lowpass: 0.48 },
      { key: 41, when: 2.5, duration: 0.75, gain: 0.88, lowpass: 0.62 },
      { key: 45, when: 3.5, duration: 0.5, gain: 0.82, lowpass: 0.58 },
    ]),
  };

  base.patterns["pat-lead"] = {
    ...base.patterns["pat-lead"]!,
    name: "Dub Chord Stab",
    keys: makeKeys("dubld", [
      { key: 62, when: 0.75, duration: 0.25, gain: 0.85, pan: -0.35 },
      { key: 65, when: 0.75, duration: 0.25, gain: 0.8, pan: 0.35 },
      { key: 69, when: 0.75, duration: 0.25, gain: 0.75, pan: 0 },
      { key: 62, when: 4.75, duration: 0.25, gain: 0.82, pan: 0.35 },
      { key: 65, when: 4.75, duration: 0.25, gain: 0.78, pan: -0.35 },
      { key: 69, when: 4.75, duration: 0.25, gain: 0.74, pan: 0 },
    ]),
  };

  base.effects["fx-lead-delay"] = {
    id: "fx-lead-delay",
    dest: "ch-lead",
    order: 0,
    type: "delay",
    toggle: true,
    data: { delayTime: 0.363, feedback: 0.58, mix: 0.52 },
  };
  return base;
}

export function createBlankSong(): GsSong {
  return {
    format: "gridsound-beast",
    version: 1,
    id: "gs-blank",
    name: "Untitled GridSound Project",
    bpm: 128,
    beatsPerMeasure: 4,
    stepsPerBeat: 4,
    duration: 16,
    loopA: 0,
    loopB: 16,
    channels: {
      main: {
        id: "main",
        name: "Master",
        order: 0,
        color: "#B6FF3B",
        gain: 0.9,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "",
      },
      "ch-drums": {
        id: "ch-drums",
        name: "Drums",
        order: 1,
        color: "#FF2E9A",
        gain: 0.9,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-synth1": {
        id: "ch-synth1",
        name: "Synth 1",
        order: 2,
        color: "#22E4FF",
        gain: 0.8,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
    },
    effects: {},
    synths: {
      "syn-1": {
        id: "syn-1",
        name: "Init Saw",
        dest: "ch-synth1",
        color: "#22E4FF",
        oscillators: [
          { id: "osc-init-1", order: 0, type: "sawtooth", detune: 0, fine: 0, pan: 0, gain: 0.8 },
        ],
        env: { attack: 0.01, decay: 0.25, sustain: 0.45, release: 0.2 },
        filter: { cutoff: 2400, resonance: 2.5, envMod: 0.45 },
        lfo: { toggle: false, type: "sine", rate: 2, amp: 0.25, target: "cutoff" },
      },
    },
    patterns: {
      "pat-drums-1": {
        id: "pat-drums-1",
        name: "Drums 1",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: {},
      },
      "pat-synth-1": {
        id: "pat-synth-1",
        name: "Pattern 1",
        type: "synth",
        synthId: "syn-1",
        dest: "ch-synth1",
        duration: 4,
        color: "#22E4FF",
        keys: {},
      },
    },
    tracks: {
      "tr-1": { id: "tr-1", name: "Drums", order: 0, color: "#FF2E9A", toggle: true },
      "tr-2": { id: "tr-2", name: "Synth 1", order: 1, color: "#22E4FF", toggle: true },
    },
    blocks: {},
  };
}

export function getActiveSection(song: GsSong, beat: number) {
  if (!song.sections || song.sections.length === 0) return null;
  return (
    song.sections.find((s) => beat >= s.startBeat && beat < s.endBeat) ??
    song.sections[song.sections.length - 1] ??
    null
  );
}

/**
 * Flagship 2026 Chart Psytrance Showcase: "Solar Horizon"
 * 140 BPM · F# Phrygian Dominant · 16 Bars (64 beats)
 * Full narrative arc: Atmospheric Intro -> Tension Build -> Mainstage Drop A -> Peak Climax
 */
export function createPsytrance2026Song(): GsSong {
  return {
    format: "gridsound-beast",
    version: 1,
    id: "gs-psy2026-140",
    name: "Solar Horizon (Psy 2026 · 140)",
    bpm: 140,
    beatsPerMeasure: 4,
    stepsPerBeat: 4,
    duration: 64, // 16 bars
    loopA: 0,
    loopB: 64,
    sections: [
      {
        id: "sec-intro",
        name: "01 · Atmospheric Intro",
        subtitle: "Phrygian pad drone, stereo FM echoes & rising sub pulse",
        startBeat: 0,
        endBeat: 16,
        color: "#9B6BFF",
      },
      {
        id: "sec-build",
        name: "02 · Tension Build",
        subtitle: "Filtered K-B-B-B bass sweep, 303 acid climb & 16th snare roll",
        startBeat: 16,
        endBeat: 32,
        color: "#FFB020",
      },
      {
        id: "sec-drop",
        name: "03 · Mainstage Drop A",
        subtitle: "Phase-locked 140 BPM psy kick, rolling bass & FM call-and-response",
        startBeat: 32,
        endBeat: 48,
        color: "#B6FF3B",
      },
      {
        id: "sec-climax",
        name: "04 · Peak Climax",
        subtitle: "Full festival stack, euphoric gate arpeggio & turnaround cascade",
        startBeat: 48,
        endBeat: 64,
        color: "#22E4FF",
      },
    ],
    channels: {
      main: {
        id: "main",
        name: "Master",
        order: 0,
        color: "#B6FF3B",
        gain: 0.92,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "",
      },
      "ch-drums": {
        id: "ch-drums",
        name: "Psy Drums",
        order: 1,
        color: "#FF2E9A",
        gain: 0.95,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-bass": {
        id: "ch-bass",
        name: "Psy Bass",
        order: 2,
        color: "#B6FF3B",
        gain: 0.88,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-acid": {
        id: "ch-acid",
        name: "Acid 303",
        order: 3,
        color: "#FFB020",
        gain: 0.72,
        pan: -0.1,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-lead": {
        id: "ch-lead",
        name: "FM Lead",
        order: 4,
        color: "#22E4FF",
        gain: 0.74,
        pan: 0.1,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-pad": {
        id: "ch-pad",
        name: "Atmos Pad",
        order: 5,
        color: "#9B6BFF",
        gain: 0.64,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-arp": {
        id: "ch-arp",
        name: "Gate Arp",
        order: 6,
        color: "#22E4FF",
        gain: 0.68,
        pan: 0.06,
        toggle: true,
        solo: false,
        dest: "main",
      },
    },
    effects: {
      "fx-psy-bass-sat": {
        id: "fx-psy-bass-sat",
        dest: "ch-bass",
        order: 0,
        type: "distortion",
        toggle: true,
        data: { drive: 0.28, mix: 0.34 },
      },
      "fx-psy-acid-sat": {
        id: "fx-psy-acid-sat",
        dest: "ch-acid",
        order: 0,
        type: "distortion",
        toggle: true,
        data: { drive: 0.42, mix: 0.38 },
      },
      "fx-psy-acid-delay": {
        id: "fx-psy-acid-delay",
        dest: "ch-acid",
        order: 1,
        type: "delay",
        toggle: true,
        // Dotted-8th at 140 BPM = 0.3214s
        data: { delayTime: 0.321, feedback: 0.44, mix: 0.36 },
      },
      "fx-psy-lead-delay": {
        id: "fx-psy-lead-delay",
        dest: "ch-lead",
        order: 0,
        type: "delay",
        toggle: true,
        data: { delayTime: 0.321, feedback: 0.48, mix: 0.38 },
      },
      "fx-psy-lead-verb": {
        id: "fx-psy-lead-verb",
        dest: "ch-lead",
        order: 1,
        type: "reverb",
        toggle: true,
        data: { decay: 2.4, mix: 0.28 },
      },
      "fx-psy-pad-verb": {
        id: "fx-psy-pad-verb",
        dest: "ch-pad",
        order: 0,
        type: "reverb",
        toggle: true,
        data: { decay: 3.4, mix: 0.56 },
      },
      "fx-psy-arp-delay": {
        id: "fx-psy-arp-delay",
        dest: "ch-arp",
        order: 0,
        type: "delay",
        toggle: true,
        // 8th-note sync at 140 BPM = 0.214s
        data: { delayTime: 0.214, feedback: 0.42, mix: 0.35 },
      },
      "fx-psy-main-filter": {
        id: "fx-psy-main-filter",
        dest: "main",
        order: 0,
        type: "filter",
        toggle: false,
        data: { filterType: "lowpass", frequency: 16000, Q: 1.4, gain: 0, mix: 1 },
      },
    },
    synths: {
      "syn-psy-bass": {
        id: "syn-psy-bass",
        name: "Psy Sub-Saw Bass",
        dest: "ch-bass",
        color: "#B6FF3B",
        oscillators: [
          { id: "osc-pb1", order: 0, type: "sawtooth", detune: 0, fine: 0, pan: 0, gain: 0.88 },
          { id: "osc-pb2", order: 1, type: "sine", detune: -12, fine: 0, pan: 0, gain: 0.56 },
          { id: "osc-pb3", order: 2, type: "sawtooth", detune: 0, fine: 4, pan: 0, gain: 0.3 },
        ],
        env: { attack: 0.002, decay: 0.11, sustain: 0.12, release: 0.045 },
        filter: { cutoff: 430, resonance: 4.2, envMod: 0.82 },
        lfo: { toggle: false, type: "sine", rate: 2.33, amp: 0.12, target: "cutoff" },
      },
      "syn-psy-acid": {
        id: "syn-psy-acid",
        name: "Acid 303 Squelch",
        dest: "ch-acid",
        color: "#FFB020",
        oscillators: [
          { id: "osc-pa1", order: 0, type: "sawtooth", detune: 0, fine: -6, pan: -0.22, gain: 0.8 },
          { id: "osc-pa2", order: 1, type: "sawtooth", detune: 12, fine: 7, pan: 0.22, gain: 0.36 },
        ],
        env: { attack: 0.006, decay: 0.19, sustain: 0.2, release: 0.11 },
        filter: { cutoff: 760, resonance: 8.5, envMod: 0.72 },
        lfo: { toggle: true, type: "triangle", rate: 2.33, amp: 0.34, target: "cutoff" },
      },
      "syn-psy-lead": {
        id: "syn-psy-lead",
        name: "Futuristic FM Lead",
        dest: "ch-lead",
        color: "#22E4FF",
        oscillators: [
          { id: "osc-pl1", order: 0, type: "sawtooth", detune: 0, fine: -11, pan: -0.45, gain: 0.72 },
          { id: "osc-pl2", order: 1, type: "sawtooth", detune: 0, fine: 11, pan: 0.45, gain: 0.72 },
          { id: "osc-pl3", order: 2, type: "triangle", detune: 12, fine: 0, pan: 0, gain: 0.38 },
        ],
        env: { attack: 0.01, decay: 0.26, sustain: 0.34, release: 0.22 },
        filter: { cutoff: 1850, resonance: 4.4, envMod: 0.54 },
        lfo: { toggle: true, type: "triangle", rate: 2.33, amp: 0.26, target: "cutoff" },
      },
      "syn-psy-pad": {
        id: "syn-psy-pad",
        name: "Phrygian Atmos Pad",
        dest: "ch-pad",
        color: "#9B6BFF",
        oscillators: [
          { id: "osc-pp1", order: 0, type: "triangle", detune: 0, fine: -8, pan: -0.6, gain: 0.68 },
          { id: "osc-pp2", order: 1, type: "sawtooth", detune: 7, fine: 8, pan: 0.6, gain: 0.34 },
          { id: "osc-pp3", order: 2, type: "sine", detune: -12, fine: 0, pan: 0, gain: 0.54 },
        ],
        env: { attack: 0.38, decay: 0.65, sustain: 0.76, release: 1.2 },
        filter: { cutoff: 1750, resonance: 1.8, envMod: 0.24 },
        lfo: { toggle: true, type: "sine", rate: 0.45, amp: 0.22, target: "cutoff" },
      },
      "syn-psy-arp": {
        id: "syn-psy-arp",
        name: "Cyber Gate Arp",
        dest: "ch-arp",
        color: "#22E4FF",
        oscillators: [
          { id: "osc-pg1", order: 0, type: "triangle", detune: 0, fine: -6, pan: -0.35, gain: 0.66 },
          { id: "osc-pg2", order: 1, type: "sawtooth", detune: 0, fine: 6, pan: 0.35, gain: 0.46 },
        ],
        env: { attack: 0.008, decay: 0.16, sustain: 0.18, release: 0.14 },
        filter: { cutoff: 1950, resonance: 3.4, envMod: 0.48 },
        lfo: { toggle: false, type: "sine", rate: 4.67, amp: 0.2, target: "cutoff" },
      },
    },
    patterns: {
      "pat-psy-intro-perc": {
        id: "pat-psy-intro-perc",
        name: "Intro Shimmer & FM Zaps",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 8,
        color: "#FF2E9A",
        keys: makeKeys("pip", [
          { key: 42, when: 0.5, gain: 0.36, pan: -0.3 },
          { key: 42, when: 1.5, gain: 0.42, pan: 0.3 },
          { key: 49, when: 1.75, gain: 0.54, pan: -0.5, lowpass: 0.45 },
          { key: 42, when: 2.5, gain: 0.46, pan: -0.3 },
          { key: 42, when: 3.5, gain: 0.5, pan: 0.3 },
          { key: 49, when: 3.75, gain: 0.62, pan: 0.5, lowpass: 0.72 },
          { key: 42, when: 4.5, gain: 0.54, pan: -0.3 },
          { key: 46, when: 5.5, gain: 0.52, pan: 0.35 },
          { key: 49, when: 5.75, gain: 0.68, pan: -0.45, lowpass: 0.85 },
          { key: 42, when: 6.5, gain: 0.58, pan: -0.3 },
          { key: 51, when: 7, gain: 0.48, pan: 0.2 },
          { key: 49, when: 7.5, gain: 0.72, pan: 0.45, lowpass: 0.96 },
          { key: 49, when: 7.75, gain: 0.78, pan: -0.4, lowpass: 1.0 },
        ]),
      },
      "pat-psy-build-drums": {
        id: "pat-psy-build-drums",
        name: "Build Kick & 16th Snare Roll",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 8,
        color: "#FF2E9A",
        keys: makeKeys("pbd", [
          // Bars 5-6: filtered psy kick enters
          { key: 36, when: 0, gain: 0.82, lowpass: 0.55 },
          { key: 36, when: 1, gain: 0.84, lowpass: 0.62 },
          { key: 36, when: 2, gain: 0.86, lowpass: 0.7 },
          { key: 36, when: 3, gain: 0.88, lowpass: 0.78 },
          { key: 42, when: 0.5, gain: 0.58, pan: -0.25 },
          { key: 42, when: 1.5, gain: 0.62, pan: 0.25 },
          { key: 42, when: 2.5, gain: 0.64, pan: -0.25 },
          { key: 42, when: 3.5, gain: 0.68, pan: 0.25 },
          // Accelerating festival snare roll (quarter -> 8th -> 16th)
          { key: 38, when: 4, gain: 0.55 },
          { key: 38, when: 4.5, gain: 0.6 },
          { key: 38, when: 5, gain: 0.66 },
          { key: 38, when: 5.5, gain: 0.72 },
          { key: 38, when: 6, gain: 0.76 },
          { key: 38, when: 6.25, gain: 0.78 },
          { key: 38, when: 6.5, gain: 0.82 },
          { key: 38, when: 6.75, gain: 0.85 },
          { key: 38, when: 7, gain: 0.9 },
          { key: 38, when: 7.25, gain: 0.94 },
          { key: 38, when: 7.5, gain: 0.98 },
          { key: 39, when: 7.5, gain: 0.92 },
          { key: 49, when: 7.75, gain: 0.96, pan: 0, lowpass: 1.0 },
        ]),
      },
      "pat-psy-drop-drums": {
        id: "pat-psy-drop-drums",
        name: "Mainstage Psy Kick & 909",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("pdd", [
          // Tight crisp 140 BPM Psy Kicks
          { key: 36, when: 0, gain: 1.0, lowpass: 1.0 },
          { key: 36, when: 1, gain: 1.0, lowpass: 1.0 },
          { key: 36, when: 2, gain: 1.0, lowpass: 1.0 },
          { key: 36, when: 3, gain: 1.0, lowpass: 1.0 },
          // Crisp psy clap/snare layer on 2 & 4
          { key: 39, when: 1, gain: 0.84 },
          { key: 39, when: 3, gain: 0.88 },
          { key: 38, when: 3, gain: 0.52 },
          // 16th-drive closed hats + offbeat open hats
          { key: 42, when: 0.25, gain: 0.42, pan: -0.25 },
          { key: 42, when: 0.75, gain: 0.48, pan: 0.25 },
          { key: 42, when: 1.25, gain: 0.42, pan: -0.25 },
          { key: 42, when: 1.75, gain: 0.5, pan: 0.25 },
          { key: 42, when: 2.25, gain: 0.44, pan: -0.25 },
          { key: 42, when: 2.75, gain: 0.52, pan: 0.25 },
          { key: 42, when: 3.25, gain: 0.46, pan: -0.25 },
          { key: 42, when: 3.75, gain: 0.56, pan: 0.25 },
          { key: 46, when: 0.5, gain: 0.72, pan: 0.3 },
          { key: 46, when: 1.5, gain: 0.68, pan: -0.3 },
          { key: 46, when: 2.5, gain: 0.74, pan: 0.3 },
          { key: 46, when: 3.5, gain: 0.76, pan: -0.3 },
          // Psy FM percussion zaps
          { key: 49, when: 1.75, gain: 0.62, pan: -0.45, lowpass: 0.82 },
          { key: 49, when: 3.75, gain: 0.68, pan: 0.45, lowpass: 0.96 },
        ]),
      },
      "pat-psy-climax-fill": {
        id: "pat-psy-climax-fill",
        name: "Climax Ride & Tom Cascade",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("pcf", [
          { key: 36, when: 0, gain: 1.0, lowpass: 1.0 },
          { key: 36, when: 1, gain: 1.0, lowpass: 1.0 },
          { key: 36, when: 2, gain: 1.0, lowpass: 1.0 },
          { key: 51, when: 0.5, gain: 0.62, pan: 0.2 },
          { key: 51, when: 1.5, gain: 0.64, pan: -0.2 },
          { key: 51, when: 2.5, gain: 0.66, pan: 0.2 },
          { key: 39, when: 1, gain: 0.86 },
          { key: 45, when: 2.5, gain: 0.84, pan: -0.4 },
          { key: 45, when: 2.75, gain: 0.88, pan: 0.4 },
          { key: 38, when: 3, gain: 0.86 },
          { key: 38, when: 3.25, gain: 0.9 },
          { key: 38, when: 3.5, gain: 0.94 },
          { key: 49, when: 3.75, gain: 0.96, pan: 0, lowpass: 1.0 },
        ]),
      },
      "pat-psy-bass-build": {
        id: "pat-psy-bass-build",
        name: "Psy Bass Build (Filter Sweep)",
        type: "synth",
        synthId: "syn-psy-bass",
        dest: "ch-bass",
        duration: 8,
        color: "#B6FF3B",
        // Rising per-note lowpass curve from 0.24 -> 0.98 showcasing GridSound per-key parameter lanes!
        keys: makeKeys("pbb", [
          { key: 42, when: 0.25, duration: 0.2, gain: 0.68, lowpass: 0.24 },
          { key: 42, when: 0.5, duration: 0.2, gain: 0.78, lowpass: 0.28 },
          { key: 42, when: 0.75, duration: 0.2, gain: 0.72, lowpass: 0.3 },
          { key: 42, when: 1.25, duration: 0.2, gain: 0.72, lowpass: 0.34 },
          { key: 42, when: 1.5, duration: 0.2, gain: 0.82, lowpass: 0.38 },
          { key: 42, when: 1.75, duration: 0.2, gain: 0.75, lowpass: 0.41 },
          { key: 42, when: 2.25, duration: 0.2, gain: 0.76, lowpass: 0.46 },
          { key: 42, when: 2.5, duration: 0.2, gain: 0.86, lowpass: 0.5 },
          { key: 42, when: 2.75, duration: 0.2, gain: 0.79, lowpass: 0.54 },
          { key: 42, when: 3.25, duration: 0.2, gain: 0.8, lowpass: 0.58 },
          { key: 43, when: 3.5, duration: 0.2, gain: 0.88, lowpass: 0.63 },
          { key: 42, when: 3.75, duration: 0.2, gain: 0.82, lowpass: 0.66 },
          { key: 42, when: 4.25, duration: 0.2, gain: 0.84, lowpass: 0.7 },
          { key: 42, when: 4.5, duration: 0.2, gain: 0.92, lowpass: 0.74 },
          { key: 42, when: 4.75, duration: 0.2, gain: 0.86, lowpass: 0.78 },
          { key: 42, when: 5.25, duration: 0.2, gain: 0.88, lowpass: 0.82 },
          { key: 46, when: 5.5, duration: 0.2, gain: 0.94, lowpass: 0.86 },
          { key: 42, when: 5.75, duration: 0.2, gain: 0.9, lowpass: 0.89 },
          { key: 42, when: 6.25, duration: 0.2, gain: 0.92, lowpass: 0.92 },
          { key: 43, when: 6.5, duration: 0.2, gain: 0.96, lowpass: 0.95 },
          { key: 49, when: 6.75, duration: 0.2, gain: 0.98, lowpass: 0.98 },
          { key: 42, when: 7.25, duration: 0.2, gain: 0.94, lowpass: 1.0 },
        ]),
      },
      "pat-psy-bass-drop": {
        id: "pat-psy-bass-drop",
        name: "Rolling K-B-B-B F#1",
        type: "synth",
        synthId: "syn-psy-bass",
        dest: "ch-bass",
        duration: 4,
        color: "#B6FF3B",
        keys: makeKeys("pbdp", [
          { key: 42, when: 0.25, duration: 0.21, gain: 0.84, lowpass: 0.84 },
          { key: 42, when: 0.5, duration: 0.21, gain: 0.98, lowpass: 0.98 },
          { key: 42, when: 0.75, duration: 0.21, gain: 0.88, lowpass: 0.86 },
          { key: 42, when: 1.25, duration: 0.21, gain: 0.84, lowpass: 0.84 },
          { key: 42, when: 1.5, duration: 0.21, gain: 0.98, lowpass: 0.98 },
          { key: 42, when: 1.75, duration: 0.21, gain: 0.88, lowpass: 0.86 },
          { key: 42, when: 2.25, duration: 0.21, gain: 0.85, lowpass: 0.85 },
          { key: 43, when: 2.5, duration: 0.21, gain: 1.0, lowpass: 1.0 },
          { key: 42, when: 2.75, duration: 0.21, gain: 0.88, lowpass: 0.88 },
          { key: 42, when: 3.25, duration: 0.21, gain: 0.85, lowpass: 0.85 },
          { key: 46, when: 3.5, duration: 0.21, gain: 0.98, lowpass: 1.0 },
          { key: 49, when: 3.75, duration: 0.21, gain: 0.94, lowpass: 0.96 },
        ]),
      },
      "pat-psy-acid-riser": {
        id: "pat-psy-acid-riser",
        name: "303 Phrygian Acid Line",
        type: "synth",
        synthId: "syn-psy-acid",
        dest: "ch-acid",
        duration: 8,
        color: "#FFB020",
        keys: makeKeys("par", [
          { key: 54, when: 0, duration: 0.25, gain: 0.82, pan: -0.4, lowpass: 0.68 },
          { key: 55, when: 0.5, duration: 0.25, gain: 0.88, pan: 0.4, lowpass: 0.74 },
          { key: 58, when: 1, duration: 0.25, gain: 0.92, pan: -0.3, lowpass: 0.82 },
          { key: 61, when: 1.75, duration: 0.25, gain: 0.95, pan: 0.35, lowpass: 0.88 },
          { key: 58, when: 2.5, duration: 0.25, gain: 0.86, pan: -0.35, lowpass: 0.78 },
          { key: 55, when: 3, duration: 0.25, gain: 0.9, pan: 0.3, lowpass: 0.84 },
          { key: 54, when: 3.5, duration: 0.5, gain: 0.92, pan: 0, lowpass: 0.9 },
          { key: 61, when: 4, duration: 0.25, gain: 0.9, pan: -0.45, lowpass: 0.86 },
          { key: 62, when: 4.5, duration: 0.25, gain: 0.94, pan: 0.45, lowpass: 0.94 },
          { key: 66, when: 5, duration: 0.5, gain: 1.0, pan: 0, lowpass: 1.0 },
          { key: 62, when: 6, duration: 0.25, gain: 0.88, pan: -0.35, lowpass: 0.9 },
          { key: 61, when: 6.5, duration: 0.25, gain: 0.92, pan: 0.35, lowpass: 0.94 },
          { key: 58, when: 7, duration: 0.25, gain: 0.94, pan: -0.2, lowpass: 0.96 },
          { key: 55, when: 7.5, duration: 0.5, gain: 0.96, pan: 0.2, lowpass: 1.0 },
        ]),
      },
      "pat-psy-lead-hook": {
        id: "pat-psy-lead-hook",
        name: "Solar Horizon FM Hook",
        type: "synth",
        synthId: "syn-psy-lead",
        dest: "ch-lead",
        duration: 8,
        color: "#22E4FF",
        keys: makeKeys("plh", [
          { key: 66, when: 0, duration: 0.5, gain: 0.9, pan: -0.35, lowpass: 0.92 },
          { key: 70, when: 0.75, duration: 0.5, gain: 0.86, pan: 0.35, lowpass: 0.95 },
          { key: 73, when: 1.5, duration: 0.75, gain: 0.96, pan: -0.2, lowpass: 1.0 },
          { key: 74, when: 2.5, duration: 0.5, gain: 0.92, pan: 0.3, lowpass: 0.96 },
          { key: 73, when: 3.25, duration: 0.5, gain: 0.84, pan: 0, lowpass: 0.88 },
          { key: 70, when: 4, duration: 0.5, gain: 0.88, pan: -0.4, lowpass: 0.94 },
          { key: 73, when: 4.75, duration: 0.5, gain: 0.94, pan: 0.4, lowpass: 0.98 },
          { key: 78, when: 5.5, duration: 0.75, gain: 1.0, pan: 0, lowpass: 1.0 },
          { key: 74, when: 6.5, duration: 0.5, gain: 0.9, pan: -0.25, lowpass: 0.92 },
          { key: 67, when: 7.25, duration: 0.75, gain: 0.88, pan: 0.25, lowpass: 0.94 },
        ]),
      },
      "pat-psy-pad": {
        id: "pat-psy-pad",
        name: "F# Phrygian Horizon Pad",
        type: "synth",
        synthId: "syn-psy-pad",
        dest: "ch-pad",
        duration: 16,
        color: "#9B6BFF",
        keys: makeKeys("ppd", [
          // F# major / Phrygian Dominant harmonic tension (F# - A# - C#) -> G major (G - B - D)
          { key: 54, when: 0, duration: 8, gain: 0.62, pan: -0.35, lowpass: 0.72 },
          { key: 58, when: 0, duration: 8, gain: 0.56, pan: 0.35, lowpass: 0.78 },
          { key: 61, when: 0, duration: 8, gain: 0.6, pan: 0, lowpass: 0.82 },
          { key: 55, when: 8, duration: 8, gain: 0.64, pan: -0.3, lowpass: 0.84 },
          { key: 59, when: 8, duration: 8, gain: 0.58, pan: 0.3, lowpass: 0.88 },
          { key: 62, when: 8, duration: 8, gain: 0.62, pan: 0, lowpass: 0.92 },
        ]),
      },
      "pat-psy-gate-arp": {
        id: "pat-psy-gate-arp",
        name: "Cyber Gate Euphoria Arp",
        type: "synth",
        synthId: "syn-psy-arp",
        dest: "ch-arp",
        duration: 4,
        color: "#22E4FF",
        keys: makeKeys("pga", [
          { key: 66, when: 0, duration: 0.2, gain: 0.78, pan: -0.45 },
          { key: 70, when: 0.25, duration: 0.2, gain: 0.72, pan: 0.45 },
          { key: 73, when: 0.5, duration: 0.2, gain: 0.88, pan: -0.3 },
          { key: 78, when: 0.75, duration: 0.2, gain: 0.94, pan: 0.3 },
          { key: 73, when: 1, duration: 0.2, gain: 0.76, pan: -0.4 },
          { key: 70, when: 1.25, duration: 0.2, gain: 0.72, pan: 0.4 },
          { key: 67, when: 1.5, duration: 0.2, gain: 0.84, pan: -0.25 },
          { key: 74, when: 1.75, duration: 0.2, gain: 0.9, pan: 0.25 },
          { key: 66, when: 2, duration: 0.2, gain: 0.8, pan: -0.45 },
          { key: 70, when: 2.25, duration: 0.2, gain: 0.74, pan: 0.45 },
          { key: 73, when: 2.5, duration: 0.2, gain: 0.9, pan: -0.3 },
          { key: 78, when: 2.75, duration: 0.2, gain: 0.96, pan: 0.3 },
          { key: 79, when: 3, duration: 0.2, gain: 0.92, pan: -0.35 },
          { key: 78, when: 3.25, duration: 0.2, gain: 0.86, pan: 0.35 },
          { key: 74, when: 3.5, duration: 0.2, gain: 0.88, pan: -0.2 },
          { key: 73, when: 3.75, duration: 0.2, gain: 0.82, pan: 0.2 },
        ]),
      },
    },
    tracks: {
      "tr-1": { id: "tr-1", name: "Psy Drums", order: 0, color: "#FF2E9A", toggle: true },
      "tr-2": { id: "tr-2", name: "Psy Bass", order: 1, color: "#B6FF3B", toggle: true },
      "tr-3": { id: "tr-3", name: "Acid 303", order: 2, color: "#FFB020", toggle: true },
      "tr-4": { id: "tr-4", name: "FM Lead", order: 3, color: "#22E4FF", toggle: true },
      "tr-5": { id: "tr-5", name: "Atmos Pad", order: 4, color: "#9B6BFF", toggle: true },
      "tr-6": { id: "tr-6", name: "Gate Arp", order: 5, color: "#22E4FF", toggle: true },
    },
    blocks: {
      // Track 1: Psy Drums (Intro shimmer -> Build kick+snare -> Drop A -> Climax + turnaround fill)
      "pblk-d1": { id: "pblk-d1", patternId: "pat-psy-intro-perc", trackId: "tr-1", when: 8, offset: 0, duration: 8 },
      "pblk-d2": { id: "pblk-d2", patternId: "pat-psy-build-drums", trackId: "tr-1", when: 16, offset: 0, duration: 8 },
      "pblk-d3": { id: "pblk-d3", patternId: "pat-psy-build-drums", trackId: "tr-1", when: 24, offset: 0, duration: 8 },
      "pblk-d4": { id: "pblk-d4", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 32, offset: 0, duration: 4 },
      "pblk-d5": { id: "pblk-d5", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 36, offset: 0, duration: 4 },
      "pblk-d6": { id: "pblk-d6", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 40, offset: 0, duration: 4 },
      "pblk-d7": { id: "pblk-d7", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 44, offset: 0, duration: 4 },
      "pblk-d8": { id: "pblk-d8", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 48, offset: 0, duration: 4 },
      "pblk-d9": { id: "pblk-d9", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 52, offset: 0, duration: 4 },
      "pblk-d10": { id: "pblk-d10", patternId: "pat-psy-drop-drums", trackId: "tr-1", when: 56, offset: 0, duration: 4 },
      "pblk-d11": { id: "pblk-d11", patternId: "pat-psy-climax-fill", trackId: "tr-1", when: 60, offset: 0, duration: 4 },

      // Track 2: Psy Bass (Enters filtered in Bar 3 -> Rising build sweep -> Full K-B-B-B Drop & Climax)
      "pblk-b1": { id: "pblk-b1", patternId: "pat-psy-bass-build", trackId: "tr-2", when: 8, offset: 0, duration: 8 },
      "pblk-b2": { id: "pblk-b2", patternId: "pat-psy-bass-build", trackId: "tr-2", when: 16, offset: 0, duration: 8 },
      "pblk-b3": { id: "pblk-b3", patternId: "pat-psy-bass-build", trackId: "tr-2", when: 24, offset: 0, duration: 8 },
      "pblk-b4": { id: "pblk-b4", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 32, offset: 0, duration: 4 },
      "pblk-b5": { id: "pblk-b5", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 36, offset: 0, duration: 4 },
      "pblk-b6": { id: "pblk-b6", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 40, offset: 0, duration: 4 },
      "pblk-b7": { id: "pblk-b7", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 44, offset: 0, duration: 4 },
      "pblk-b8": { id: "pblk-b8", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 48, offset: 0, duration: 4 },
      "pblk-b9": { id: "pblk-b9", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 52, offset: 0, duration: 4 },
      "pblk-b10": { id: "pblk-b10", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 56, offset: 0, duration: 4 },
      "pblk-b11": { id: "pblk-b11", patternId: "pat-psy-bass-drop", trackId: "tr-2", when: 60, offset: 0, duration: 4 },

      // Track 3: Acid 303 Squelch (Rises through Build, cuts & weaves through Drop & Climax)
      "pblk-a1": { id: "pblk-a1", patternId: "pat-psy-acid-riser", trackId: "tr-3", when: 16, offset: 0, duration: 8 },
      "pblk-a2": { id: "pblk-a2", patternId: "pat-psy-acid-riser", trackId: "tr-3", when: 24, offset: 0, duration: 8 },
      "pblk-a3": { id: "pblk-a3", patternId: "pat-psy-acid-riser", trackId: "tr-3", when: 32, offset: 0, duration: 8 },
      "pblk-a4": { id: "pblk-a4", patternId: "pat-psy-acid-riser", trackId: "tr-3", when: 48, offset: 0, duration: 8 },
      "pblk-a5": { id: "pblk-a5", patternId: "pat-psy-acid-riser", trackId: "tr-3", when: 56, offset: 0, duration: 8 },

      // Track 4: Futuristic FM Lead (Teases in Intro bars 3-4, returns full power in Drop & Climax)
      "pblk-l1": { id: "pblk-l1", patternId: "pat-psy-lead-hook", trackId: "tr-4", when: 8, offset: 0, duration: 8 },
      "pblk-l2": { id: "pblk-l2", patternId: "pat-psy-lead-hook", trackId: "tr-4", when: 32, offset: 0, duration: 8 },
      "pblk-l3": { id: "pblk-l3", patternId: "pat-psy-lead-hook", trackId: "tr-4", when: 40, offset: 0, duration: 8 },
      "pblk-l4": { id: "pblk-l4", patternId: "pat-psy-lead-hook", trackId: "tr-4", when: 48, offset: 0, duration: 8 },
      "pblk-l5": { id: "pblk-l5", patternId: "pat-psy-lead-hook", trackId: "tr-4", when: 56, offset: 0, duration: 8 },

      // Track 5: Phrygian Atmos Pad (Opens the Cinematic Intro immediately on Bar 1 & returns for Peak Climax)
      "pblk-p1": { id: "pblk-p1", patternId: "pat-psy-pad", trackId: "tr-5", when: 0, offset: 0, duration: 16 },
      "pblk-p2": { id: "pblk-p2", patternId: "pat-psy-pad", trackId: "tr-5", when: 16, offset: 0, duration: 16 },
      "pblk-p3": { id: "pblk-p3", patternId: "pat-psy-pad", trackId: "tr-5", when: 48, offset: 0, duration: 16 },

      // Track 6: Cyber Gate Arp (Unlocks in Peak Climax Bars 13-16 for maximum festival lift)
      "pblk-g1": { id: "pblk-g1", patternId: "pat-psy-gate-arp", trackId: "tr-6", when: 48, offset: 0, duration: 4 },
      "pblk-g2": { id: "pblk-g2", patternId: "pat-psy-gate-arp", trackId: "tr-6", when: 52, offset: 0, duration: 4 },
      "pblk-g3": { id: "pblk-g3", patternId: "pat-psy-gate-arp", trackId: "tr-6", when: 56, offset: 0, duration: 4 },
      "pblk-g4": { id: "pblk-g4", patternId: "pat-psy-gate-arp", trackId: "tr-6", when: 60, offset: 0, duration: 4 },
    },
  };
}

/**
 * Flagship Real-World Studio Demo: "Midnight Horizon"
 * 124 BPM · D Minor (Dm9 -> Bbmaj9 -> Fmaj7 -> Am7/C) · 16 Bars (64 beats)
 * Warm Afterlife / Melodic Techno / Organic House production showcasing BEAST's
 * analog ladder synth, stereo unison, sidechained sub-bass, damped hall reverb,
 * ping-pong tape echo, and studio percussion kit.
 */
export function createMidnightHorizonSong(): GsSong {
  return {
    format: "gridsound-beast",
    version: 1,
    id: "gs-midnight-horizon-124",
    name: "Midnight Horizon (Melodic Techno · 124)",
    bpm: 124,
    beatsPerMeasure: 4,
    stepsPerBeat: 4,
    duration: 64,
    loopA: 0,
    loopB: 64,
    sections: [
      {
        id: "mh-intro",
        name: "01 · Sunset Intro",
        subtitle: "Warm Juno Dm9–Bbmaj9 chords, cathedral pad & dotted-8th velvet pluck",
        startBeat: 0,
        endBeat: 16,
        color: "#9B6BFF",
      },
      {
        id: "mh-build",
        name: "02 · Rising Groove",
        subtitle: "Sidechained Moog sub-bass filter sweep, club kick, hats & snare lift",
        startBeat: 16,
        endBeat: 32,
        color: "#FFB020",
      },
      {
        id: "mh-drop",
        name: "03 · Mainstage Drop",
        subtitle: "Full 124 BPM studio rhythm, pumping sub-bass & soaring Prophet lead",
        startBeat: 32,
        endBeat: 48,
        color: "#B6FF3B",
      },
      {
        id: "mh-climax",
        name: "04 · Euphoric Climax",
        subtitle: "Wide stereo ensemble with octave shimmer pluck, ride groove & tom fill",
        startBeat: 48,
        endBeat: 64,
        color: "#22E4FF",
      },
    ],
    channels: {
      main: {
        id: "main",
        name: "Master",
        order: 0,
        color: "#B6FF3B",
        gain: 0.92,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "",
      },
      "ch-drums": {
        id: "ch-drums",
        name: "Studio Drums",
        order: 1,
        color: "#FF2E9A",
        gain: 0.94,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-bass": {
        id: "ch-bass",
        name: "Moog Sub Bass",
        order: 2,
        color: "#B6FF3B",
        gain: 0.92,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-chords": {
        id: "ch-chords",
        name: "Juno Chords",
        order: 3,
        color: "#FFB020",
        gain: 0.72,
        pan: -0.06,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-pluck": {
        id: "ch-pluck",
        name: "Velvet Pluck",
        order: 4,
        color: "#22E4FF",
        gain: 0.74,
        pan: 0.08,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-lead": {
        id: "ch-lead",
        name: "Horizon Lead",
        order: 5,
        color: "#38BDF8",
        gain: 0.78,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
      "ch-pad": {
        id: "ch-pad",
        name: "Cathedral Pad",
        order: 6,
        color: "#9B6BFF",
        gain: 0.64,
        pan: 0,
        toggle: true,
        solo: false,
        dest: "main",
      },
    },
    effects: {
      "fx-mh-bass-warm": {
        id: "fx-mh-bass-warm",
        dest: "ch-bass",
        order: 0,
        type: "distortion",
        toggle: true,
        data: { drive: 0.22, mix: 0.26 },
      },
      "fx-mh-chords-verb": {
        id: "fx-mh-chords-verb",
        dest: "ch-chords",
        order: 0,
        type: "reverb",
        toggle: true,
        data: { decay: 2.6, mix: 0.36 },
      },
      "fx-mh-pluck-delay": {
        id: "fx-mh-pluck-delay",
        dest: "ch-pluck",
        order: 0,
        type: "delay",
        toggle: true,
        // Dotted-8th at 124 BPM = 0.363s
        data: { delayTime: 0.363, feedback: 0.44, mix: 0.42 },
      },
      "fx-mh-pluck-verb": {
        id: "fx-mh-pluck-verb",
        dest: "ch-pluck",
        order: 1,
        type: "reverb",
        toggle: true,
        data: { decay: 2.2, mix: 0.26 },
      },
      "fx-mh-lead-delay": {
        id: "fx-mh-lead-delay",
        dest: "ch-lead",
        order: 0,
        type: "delay",
        toggle: true,
        data: { delayTime: 0.363, feedback: 0.46, mix: 0.38 },
      },
      "fx-mh-lead-verb": {
        id: "fx-mh-lead-verb",
        dest: "ch-lead",
        order: 1,
        type: "reverb",
        toggle: true,
        data: { decay: 2.9, mix: 0.38 },
      },
      "fx-mh-pad-verb": {
        id: "fx-mh-pad-verb",
        dest: "ch-pad",
        order: 0,
        type: "reverb",
        toggle: true,
        data: { decay: 3.6, mix: 0.54 },
      },
      "fx-mh-drums-verb": {
        id: "fx-mh-drums-verb",
        dest: "ch-drums",
        order: 0,
        type: "reverb",
        toggle: true,
        data: { decay: 1.1, mix: 0.1 },
      },
    },
    synths: {
      "syn-mh-bass": {
        id: "syn-mh-bass",
        name: "Moog Warm Sub",
        dest: "ch-bass",
        color: "#B6FF3B",
        oscillators: [
          { id: "osc-mb1", order: 0, type: "sawtooth", detune: 0, fine: 0, pan: 0, gain: 0.78 },
          { id: "osc-mb2", order: 1, type: "sine", detune: -12, fine: 0, pan: 0, gain: 0.72 },
          { id: "osc-mb3", order: 2, type: "triangle", detune: 0, fine: 3, pan: 0, gain: 0.36 },
        ],
        env: { attack: 0.008, decay: 0.22, sustain: 0.56, release: 0.14 },
        filter: { cutoff: 360, resonance: 2.6, envMod: 0.52 },
        lfo: { toggle: false, type: "sine", rate: 1.0, amp: 0.1, target: "cutoff" },
      },
      "syn-mh-chords": {
        id: "syn-mh-chords",
        name: "Juno-106 Warm Poly",
        dest: "ch-chords",
        color: "#FFB020",
        oscillators: [
          { id: "osc-mc1", order: 0, type: "sawtooth", detune: 0, fine: -8, pan: -0.35, gain: 0.58 },
          { id: "osc-mc2", order: 1, type: "triangle", detune: 0, fine: 7, pan: 0.35, gain: 0.64 },
          { id: "osc-mc3", order: 2, type: "sine", detune: -12, fine: 0, pan: 0, gain: 0.34 },
        ],
        env: { attack: 0.025, decay: 0.52, sustain: 0.42, release: 0.65 },
        filter: { cutoff: 1280, resonance: 2.1, envMod: 0.42 },
        lfo: { toggle: true, type: "sine", rate: 0.55, amp: 0.14, target: "cutoff" },
      },
      "syn-mh-pluck": {
        id: "syn-mh-pluck",
        name: "Velvet Analog Pluck",
        dest: "ch-pluck",
        color: "#22E4FF",
        oscillators: [
          { id: "osc-mp1", order: 0, type: "triangle", detune: 0, fine: -5, pan: -0.28, gain: 0.74 },
          { id: "osc-mp2", order: 1, type: "sawtooth", detune: 0, fine: 5, pan: 0.28, gain: 0.44 },
          { id: "osc-mp3", order: 2, type: "sine", detune: 12, fine: 0, pan: 0, gain: 0.24 },
        ],
        env: { attack: 0.005, decay: 0.24, sustain: 0.08, release: 0.32 },
        filter: { cutoff: 1450, resonance: 2.8, envMod: 0.62 },
        lfo: { toggle: false, type: "sine", rate: 1.2, amp: 0.1, target: "cutoff" },
      },
      "syn-mh-lead": {
        id: "syn-mh-lead",
        name: "Prophet Horizon Lead",
        dest: "ch-lead",
        color: "#38BDF8",
        oscillators: [
          { id: "osc-ml1", order: 0, type: "sawtooth", detune: 0, fine: -10, pan: -0.4, gain: 0.68 },
          { id: "osc-ml2", order: 1, type: "sawtooth", detune: 0, fine: 10, pan: 0.4, gain: 0.68 },
          { id: "osc-ml3", order: 2, type: "triangle", detune: -12, fine: 0, pan: 0, gain: 0.42 },
        ],
        env: { attack: 0.028, decay: 0.34, sustain: 0.54, release: 0.46 },
        filter: { cutoff: 1650, resonance: 3.1, envMod: 0.48 },
        lfo: { toggle: true, type: "sine", rate: 4.8, amp: 0.08, target: "pitch" },
      },
      "syn-mh-pad": {
        id: "syn-mh-pad",
        name: "Cathedral String Pad",
        dest: "ch-pad",
        color: "#9B6BFF",
        oscillators: [
          { id: "osc-mpd1", order: 0, type: "sawtooth", detune: 0, fine: -12, pan: -0.55, gain: 0.52 },
          { id: "osc-mpd2", order: 1, type: "triangle", detune: 0, fine: 12, pan: 0.55, gain: 0.56 },
          { id: "osc-mpd3", order: 2, type: "sine", detune: 12, fine: 0, pan: 0, gain: 0.28 },
        ],
        env: { attack: 0.55, decay: 0.85, sustain: 0.78, release: 1.4 },
        filter: { cutoff: 1380, resonance: 1.4, envMod: 0.22 },
        lfo: { toggle: true, type: "sine", rate: 0.35, amp: 0.18, target: "cutoff" },
      },
    },
    patterns: {
      "pat-mh-intro-perc": {
        id: "pat-mh-intro-perc",
        name: "Organic Rim & Shaker Pulse",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 8,
        color: "#FF2E9A",
        keys: makeKeys("mhip", [
          { key: 49, when: 0.5, gain: 0.36, pan: -0.3, lowpass: 0.65 },
          { key: 42, when: 1.5, gain: 0.32, pan: 0.25 },
          { key: 49, when: 2.75, gain: 0.44, pan: 0.35, lowpass: 0.78 },
          { key: 42, when: 3.5, gain: 0.36, pan: -0.25 },
          { key: 49, when: 4.5, gain: 0.42, pan: -0.35, lowpass: 0.72 },
          { key: 46, when: 5.5, gain: 0.38, pan: 0.3 },
          { key: 49, when: 6.75, gain: 0.48, pan: 0.3, lowpass: 0.86 },
          { key: 42, when: 7.5, gain: 0.44, pan: -0.2 },
        ]),
      },
      "pat-mh-build-drums": {
        id: "pat-mh-build-drums",
        name: "Deep Kick & Tension Build",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 8,
        color: "#FF2E9A",
        keys: makeKeys("mhbd", [
          // Warm four-on-the-floor studio kick
          { key: 36, when: 0, gain: 0.9, lowpass: 0.72 },
          { key: 36, when: 1, gain: 0.9, lowpass: 0.76 },
          { key: 36, when: 2, gain: 0.92, lowpass: 0.8 },
          { key: 36, when: 3, gain: 0.92, lowpass: 0.84 },
          { key: 36, when: 4, gain: 0.95, lowpass: 0.88 },
          { key: 36, when: 5, gain: 0.95, lowpass: 0.92 },
          { key: 36, when: 6, gain: 0.98, lowpass: 0.96 },
          // Natural claps on 2 & 4
          { key: 39, when: 1, gain: 0.74 },
          { key: 39, when: 3, gain: 0.76 },
          { key: 39, when: 5, gain: 0.8 },
          // Crisp offbeat hats + organic rim
          { key: 42, when: 0.5, gain: 0.52, pan: -0.2 },
          { key: 42, when: 1.5, gain: 0.56, pan: 0.2 },
          { key: 42, when: 2.5, gain: 0.54, pan: -0.2 },
          { key: 42, when: 3.5, gain: 0.58, pan: 0.2 },
          { key: 49, when: 2.75, gain: 0.48, pan: 0.35, lowpass: 0.8 },
          { key: 49, when: 4.75, gain: 0.52, pan: -0.35, lowpass: 0.85 },
          // Smooth acoustic snare build into drop
          { key: 38, when: 6.5, gain: 0.58 },
          { key: 38, when: 7, gain: 0.7 },
          { key: 38, when: 7.25, gain: 0.74 },
          { key: 38, when: 7.5, gain: 0.84 },
          { key: 39, when: 7.5, gain: 0.82 },
          { key: 38, when: 7.75, gain: 0.92 },
        ]),
      },
      "pat-mh-drop-drums": {
        id: "pat-mh-drop-drums",
        name: "124 BPM Club Groove",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("mhdd", [
          // Deep studio club kick
          { key: 36, when: 0, gain: 1.0, lowpass: 0.94 },
          { key: 36, when: 1, gain: 0.98, lowpass: 0.92 },
          { key: 36, when: 2, gain: 1.0, lowpass: 0.95 },
          { key: 36, when: 3, gain: 0.98, lowpass: 0.92 },
          // Layered handclap + subtle snare snap on 2 & 4
          { key: 39, when: 1, gain: 0.84 },
          { key: 39, when: 3, gain: 0.86 },
          { key: 38, when: 3, gain: 0.34 },
          // Humanized 16th hi-hats + offbeat open hats
          { key: 42, when: 0.25, gain: 0.32, pan: -0.22 },
          { key: 42, when: 0.75, gain: 0.44, pan: 0.22 },
          { key: 42, when: 1.25, gain: 0.34, pan: -0.22 },
          { key: 42, when: 1.75, gain: 0.48, pan: 0.22 },
          { key: 42, when: 2.25, gain: 0.32, pan: -0.22 },
          { key: 42, when: 2.75, gain: 0.46, pan: 0.22 },
          { key: 42, when: 3.25, gain: 0.36, pan: -0.22 },
          { key: 42, when: 3.75, gain: 0.52, pan: 0.22 },
          { key: 46, when: 0.5, gain: 0.62, pan: 0.28 },
          { key: 46, when: 1.5, gain: 0.58, pan: -0.28 },
          { key: 46, when: 2.5, gain: 0.64, pan: 0.28 },
          { key: 46, when: 3.5, gain: 0.66, pan: -0.28 },
          // Organic wooden rimshot groove accents
          { key: 49, when: 1.75, gain: 0.46, pan: -0.38, lowpass: 0.78 },
          { key: 49, when: 3.75, gain: 0.52, pan: 0.38, lowpass: 0.88 },
        ]),
      },
      "pat-mh-climax-fill": {
        id: "pat-mh-climax-fill",
        name: "Ride Shimmer & Tom Turnaround",
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        duration: 4,
        color: "#FF2E9A",
        keys: makeKeys("mhcf", [
          { key: 36, when: 0, gain: 1.0, lowpass: 0.95 },
          { key: 36, when: 1, gain: 0.98, lowpass: 0.94 },
          { key: 36, when: 2, gain: 1.0, lowpass: 0.95 },
          { key: 39, when: 1, gain: 0.86 },
          { key: 51, when: 0.5, gain: 0.56, pan: 0.22 },
          { key: 51, when: 1.5, gain: 0.58, pan: -0.22 },
          { key: 51, when: 2.5, gain: 0.6, pan: 0.22 },
          { key: 45, when: 2.75, gain: 0.78, pan: -0.35 },
          { key: 45, when: 3.25, gain: 0.84, pan: 0.25 },
          { key: 38, when: 3.5, gain: 0.82 },
          { key: 39, when: 3.75, gain: 0.88 },
        ]),
      },
      "pat-mh-bass-build": {
        id: "pat-mh-bass-build",
        name: "Sub Bass Filter Sweep (Dm -> Bb -> F -> Am)",
        type: "synth",
        synthId: "syn-mh-bass",
        dest: "ch-bass",
        duration: 16,
        color: "#B6FF3B",
        // Warm rolling 8th-note sub-bass rising smoothly in filter cutoff from 0.28 -> 0.96
        keys: makeKeys("mhbb", [
          // Bars 1-2: D1 (38)
          { key: 38, when: 0.5, duration: 0.45, gain: 0.76, lowpass: 0.28 },
          { key: 38, when: 1.5, duration: 0.45, gain: 0.82, lowpass: 0.34 },
          { key: 38, when: 2.5, duration: 0.45, gain: 0.8, lowpass: 0.38 },
          { key: 38, when: 3.5, duration: 0.45, gain: 0.84, lowpass: 0.44 },
          // Bars 3-4: Bb0 (34)
          { key: 34, when: 4.5, duration: 0.45, gain: 0.84, lowpass: 0.5 },
          { key: 34, when: 5.5, duration: 0.45, gain: 0.88, lowpass: 0.56 },
          { key: 34, when: 6.5, duration: 0.45, gain: 0.86, lowpass: 0.62 },
          { key: 34, when: 7.5, duration: 0.45, gain: 0.9, lowpass: 0.68 },
          // Bars 5-6: F1 (41)
          { key: 41, when: 8.5, duration: 0.45, gain: 0.88, lowpass: 0.72 },
          { key: 41, when: 9.5, duration: 0.45, gain: 0.92, lowpass: 0.78 },
          { key: 41, when: 10.5, duration: 0.45, gain: 0.9, lowpass: 0.82 },
          { key: 41, when: 11.5, duration: 0.45, gain: 0.94, lowpass: 0.86 },
          // Bars 7-8: C1 (36) -> A0 (33) turnaround
          { key: 36, when: 12.5, duration: 0.45, gain: 0.92, lowpass: 0.9 },
          { key: 36, when: 13.5, duration: 0.45, gain: 0.95, lowpass: 0.93 },
          { key: 33, when: 14.5, duration: 0.45, gain: 0.94, lowpass: 0.96 },
          { key: 33, when: 15.5, duration: 0.45, gain: 0.96, lowpass: 1.0 },
        ]),
      },
      "pat-mh-bass-drop": {
        id: "pat-mh-bass-drop",
        name: "Pumping Melodic Techno Bassline",
        type: "synth",
        synthId: "syn-mh-bass",
        dest: "ch-bass",
        duration: 16,
        color: "#B6FF3B",
        keys: makeKeys("mhbdp", [
          // Bar 1 (Dm): deep syncopated pumping bass
          { key: 38, when: 0, duration: 0.75, gain: 0.94, lowpass: 0.82 },
          { key: 38, when: 0.75, duration: 0.75, gain: 0.96, lowpass: 0.92 },
          { key: 38, when: 1.5, duration: 0.45, gain: 0.92, lowpass: 0.88 },
          { key: 38, when: 2.0, duration: 0.75, gain: 0.94, lowpass: 0.85 },
          { key: 45, when: 2.75, duration: 0.5, gain: 0.88, lowpass: 0.95 },
          { key: 41, when: 3.5, duration: 0.45, gain: 0.9, lowpass: 0.9 },
          // Bar 2 (Bb): warm resonant root motion
          { key: 34, when: 4.0, duration: 0.75, gain: 0.95, lowpass: 0.84 },
          { key: 34, when: 4.75, duration: 0.75, gain: 0.96, lowpass: 0.94 },
          { key: 34, when: 5.5, duration: 0.45, gain: 0.9, lowpass: 0.88 },
          { key: 34, when: 6.0, duration: 0.75, gain: 0.94, lowpass: 0.86 },
          { key: 41, when: 6.75, duration: 0.5, gain: 0.88, lowpass: 0.94 },
          { key: 38, when: 7.5, duration: 0.45, gain: 0.9, lowpass: 0.9 },
          // Bar 3 (F): uplifting bass lift
          { key: 41, when: 8.0, duration: 0.75, gain: 0.94, lowpass: 0.86 },
          { key: 41, when: 8.75, duration: 0.75, gain: 0.96, lowpass: 0.96 },
          { key: 41, when: 9.5, duration: 0.45, gain: 0.9, lowpass: 0.9 },
          { key: 41, when: 10.0, duration: 0.75, gain: 0.94, lowpass: 0.88 },
          { key: 45, when: 10.75, duration: 0.5, gain: 0.9, lowpass: 0.98 },
          { key: 43, when: 11.5, duration: 0.45, gain: 0.88, lowpass: 0.92 },
          // Bar 4 (C -> Am): emotional resolution back to D minor
          { key: 36, when: 12.0, duration: 0.75, gain: 0.94, lowpass: 0.86 },
          { key: 36, when: 12.75, duration: 0.75, gain: 0.96, lowpass: 0.94 },
          { key: 33, when: 14.0, duration: 0.75, gain: 0.94, lowpass: 0.88 },
          { key: 33, when: 14.75, duration: 0.75, gain: 0.96, lowpass: 0.96 },
          { key: 36, when: 15.5, duration: 0.45, gain: 0.9, lowpass: 0.92 },
        ]),
      },
      "pat-mh-chords": {
        id: "pat-mh-chords",
        name: "Juno Dm9–Bbmaj9–Fmaj7–Am7 Chords",
        type: "synth",
        synthId: "syn-mh-chords",
        dest: "ch-chords",
        duration: 16,
        color: "#FFB020",
        keys: makeKeys("mhch", [
          // Bar 1: Dm9 (D3, F3, A3, C4, E4) — warm rhythmic house chord pulses
          { key: 50, when: 0, duration: 1.75, gain: 0.7, pan: -0.25, lowpass: 0.78 },
          { key: 53, when: 0, duration: 1.75, gain: 0.66, pan: 0.25, lowpass: 0.8 },
          { key: 57, when: 0, duration: 1.75, gain: 0.68, pan: -0.1, lowpass: 0.84 },
          { key: 60, when: 0, duration: 1.75, gain: 0.62, pan: 0.15, lowpass: 0.82 },
          { key: 64, when: 0, duration: 1.75, gain: 0.56, pan: 0, lowpass: 0.86 },
          // Syncopated chord swell on beat 2.5
          { key: 50, when: 2.5, duration: 1.25, gain: 0.64, pan: -0.2, lowpass: 0.86 },
          { key: 53, when: 2.5, duration: 1.25, gain: 0.62, pan: 0.2, lowpass: 0.88 },
          { key: 57, when: 2.5, duration: 1.25, gain: 0.64, pan: 0, lowpass: 0.9 },
          { key: 64, when: 2.5, duration: 1.25, gain: 0.56, pan: 0.15, lowpass: 0.92 },

          // Bar 2: Bbmaj9 (Bb2, D3, F3, A3, C4)
          { key: 46, when: 4, duration: 1.75, gain: 0.7, pan: -0.25, lowpass: 0.8 },
          { key: 50, when: 4, duration: 1.75, gain: 0.66, pan: 0.25, lowpass: 0.82 },
          { key: 53, when: 4, duration: 1.75, gain: 0.68, pan: -0.1, lowpass: 0.86 },
          { key: 57, when: 4, duration: 1.75, gain: 0.62, pan: 0.15, lowpass: 0.84 },
          { key: 60, when: 4, duration: 1.75, gain: 0.58, pan: 0, lowpass: 0.88 },
          { key: 46, when: 6.5, duration: 1.25, gain: 0.64, pan: -0.2, lowpass: 0.88 },
          { key: 53, when: 6.5, duration: 1.25, gain: 0.64, pan: 0.2, lowpass: 0.9 },
          { key: 57, when: 6.5, duration: 1.25, gain: 0.62, pan: 0, lowpass: 0.92 },
          { key: 60, when: 6.5, duration: 1.25, gain: 0.58, pan: 0.15, lowpass: 0.94 },

          // Bar 3: Fmaj7 (F3, A3, C4, E4)
          { key: 53, when: 8, duration: 1.75, gain: 0.72, pan: -0.25, lowpass: 0.84 },
          { key: 57, when: 8, duration: 1.75, gain: 0.66, pan: 0.25, lowpass: 0.86 },
          { key: 60, when: 8, duration: 1.75, gain: 0.68, pan: 0, lowpass: 0.88 },
          { key: 64, when: 8, duration: 1.75, gain: 0.6, pan: 0.15, lowpass: 0.9 },
          { key: 53, when: 10.5, duration: 1.25, gain: 0.64, pan: -0.2, lowpass: 0.9 },
          { key: 57, when: 10.5, duration: 1.25, gain: 0.62, pan: 0.2, lowpass: 0.92 },
          { key: 60, when: 10.5, duration: 1.25, gain: 0.64, pan: 0, lowpass: 0.94 },
          { key: 64, when: 10.5, duration: 1.25, gain: 0.58, pan: 0.1, lowpass: 0.96 },

          // Bar 4: C6/9 -> Am7 (C3, E3, G3, A3, D4 -> A2, E3, G3, C4)
          { key: 48, when: 12, duration: 1.75, gain: 0.7, pan: -0.25, lowpass: 0.86 },
          { key: 52, when: 12, duration: 1.75, gain: 0.66, pan: 0.25, lowpass: 0.88 },
          { key: 55, when: 12, duration: 1.75, gain: 0.64, pan: 0, lowpass: 0.9 },
          { key: 62, when: 12, duration: 1.75, gain: 0.58, pan: 0.15, lowpass: 0.92 },
          { key: 45, when: 14, duration: 1.75, gain: 0.68, pan: -0.2, lowpass: 0.82 },
          { key: 52, when: 14, duration: 1.75, gain: 0.64, pan: 0.2, lowpass: 0.86 },
          { key: 55, when: 14, duration: 1.75, gain: 0.62, pan: -0.1, lowpass: 0.88 },
          { key: 60, when: 14, duration: 1.75, gain: 0.6, pan: 0.15, lowpass: 0.9 },
        ]),
      },
      "pat-mh-pluck": {
        id: "pat-mh-pluck",
        name: "Velvet Dotted-8th Pluck Motif",
        type: "synth",
        synthId: "syn-mh-pluck",
        dest: "ch-pluck",
        duration: 16,
        color: "#22E4FF",
        keys: makeKeys("mhpl", [
          // Emotional breathing motif with ping-pong delay space
          { key: 62, when: 0, duration: 0.35, gain: 0.78, pan: -0.22, lowpass: 0.72 },
          { key: 65, when: 0.75, duration: 0.35, gain: 0.74, pan: 0.22, lowpass: 0.78 },
          { key: 69, when: 1.5, duration: 0.5, gain: 0.86, pan: -0.15, lowpass: 0.86 },
          { key: 64, when: 2.5, duration: 0.4, gain: 0.72, pan: 0.2, lowpass: 0.78 },
          { key: 62, when: 3.25, duration: 0.45, gain: 0.68, pan: 0, lowpass: 0.74 },

          { key: 65, when: 4.0, duration: 0.35, gain: 0.8, pan: -0.25, lowpass: 0.78 },
          { key: 69, when: 4.75, duration: 0.35, gain: 0.76, pan: 0.25, lowpass: 0.84 },
          { key: 70, when: 5.5, duration: 0.5, gain: 0.88, pan: -0.1, lowpass: 0.9 },
          { key: 69, when: 6.5, duration: 0.4, gain: 0.74, pan: 0.2, lowpass: 0.82 },
          { key: 65, when: 7.25, duration: 0.45, gain: 0.7, pan: 0, lowpass: 0.76 },

          { key: 69, when: 8.0, duration: 0.35, gain: 0.82, pan: -0.25, lowpass: 0.84 },
          { key: 72, when: 8.75, duration: 0.35, gain: 0.84, pan: 0.25, lowpass: 0.9 },
          { key: 74, when: 9.5, duration: 0.5, gain: 0.9, pan: 0, lowpass: 0.96 },
          { key: 72, when: 10.5, duration: 0.4, gain: 0.78, pan: -0.2, lowpass: 0.86 },
          { key: 69, when: 11.25, duration: 0.45, gain: 0.74, pan: 0.2, lowpass: 0.8 },

          { key: 67, when: 12.0, duration: 0.35, gain: 0.8, pan: -0.2, lowpass: 0.84 },
          { key: 69, when: 12.75, duration: 0.35, gain: 0.82, pan: 0.2, lowpass: 0.88 },
          { key: 64, when: 13.5, duration: 0.5, gain: 0.84, pan: -0.1, lowpass: 0.86 },
          { key: 67, when: 14.5, duration: 0.4, gain: 0.78, pan: 0.2, lowpass: 0.82 },
          { key: 64, when: 15.25, duration: 0.5, gain: 0.72, pan: 0, lowpass: 0.78 },
        ]),
      },
      "pat-mh-lead": {
        id: "pat-mh-lead",
        name: "Midnight Horizon Anthem Lead",
        type: "synth",
        synthId: "syn-mh-lead",
        dest: "ch-lead",
        duration: 16,
        color: "#38BDF8",
        keys: makeKeys("mhld", [
          // Soaring, lyrical melodic techno hook with real phrasing & sustain
          { key: 69, when: 0, duration: 1.5, gain: 0.84, pan: -0.1, lowpass: 0.86 },
          { key: 72, when: 1.75, duration: 0.75, gain: 0.8, pan: 0.1, lowpass: 0.9 },
          { key: 74, when: 2.5, duration: 1.25, gain: 0.92, pan: 0, lowpass: 0.96 },

          { key: 72, when: 4.0, duration: 0.75, gain: 0.82, pan: -0.12, lowpass: 0.88 },
          { key: 70, when: 4.75, duration: 1.0, gain: 0.86, pan: 0.12, lowpass: 0.92 },
          { key: 69, when: 6.0, duration: 1.5, gain: 0.84, pan: 0, lowpass: 0.86 },

          { key: 69, when: 8.0, duration: 1.0, gain: 0.86, pan: -0.1, lowpass: 0.9 },
          { key: 72, when: 9.0, duration: 0.75, gain: 0.88, pan: 0.1, lowpass: 0.94 },
          { key: 76, when: 9.75, duration: 1.5, gain: 0.96, pan: 0, lowpass: 1.0 },
          { key: 74, when: 11.25, duration: 0.65, gain: 0.84, pan: -0.1, lowpass: 0.92 },

          { key: 72, when: 12.0, duration: 1.5, gain: 0.88, pan: 0.1, lowpass: 0.94 },
          { key: 69, when: 13.75, duration: 0.75, gain: 0.82, pan: -0.1, lowpass: 0.86 },
          { key: 67, when: 14.5, duration: 1.25, gain: 0.8, pan: 0, lowpass: 0.82 },
        ]),
      },
      "pat-mh-pad": {
        id: "pat-mh-pad",
        name: "Cathedral Horizon String Bed",
        type: "synth",
        synthId: "syn-mh-pad",
        dest: "ch-pad",
        duration: 16,
        color: "#9B6BFF",
        keys: makeKeys("mhpd", [
          // Smooth sustained stereo fifths & ninths following Dm -> Bb -> F -> Am
          { key: 50, when: 0, duration: 4, gain: 0.62, pan: -0.35, lowpass: 0.76 },
          { key: 57, when: 0, duration: 4, gain: 0.58, pan: 0.35, lowpass: 0.82 },
          { key: 62, when: 0, duration: 4, gain: 0.54, pan: 0, lowpass: 0.8 },

          { key: 46, when: 4, duration: 4, gain: 0.62, pan: -0.35, lowpass: 0.8 },
          { key: 53, when: 4, duration: 4, gain: 0.58, pan: 0.35, lowpass: 0.84 },
          { key: 62, when: 4, duration: 4, gain: 0.54, pan: 0, lowpass: 0.84 },

          { key: 53, when: 8, duration: 4, gain: 0.64, pan: -0.35, lowpass: 0.86 },
          { key: 60, when: 8, duration: 4, gain: 0.6, pan: 0.35, lowpass: 0.88 },
          { key: 64, when: 8, duration: 4, gain: 0.54, pan: 0, lowpass: 0.9 },

          { key: 48, when: 12, duration: 2, gain: 0.6, pan: -0.3, lowpass: 0.84 },
          { key: 55, when: 12, duration: 2, gain: 0.58, pan: 0.3, lowpass: 0.86 },
          { key: 45, when: 14, duration: 2, gain: 0.6, pan: -0.3, lowpass: 0.8 },
          { key: 52, when: 14, duration: 2, gain: 0.58, pan: 0.3, lowpass: 0.82 },
        ]),
      },
    },
    tracks: {
      "tr-1": { id: "tr-1", name: "Studio Drums", order: 0, color: "#FF2E9A", toggle: true },
      "tr-2": { id: "tr-2", name: "Moog Sub Bass", order: 1, color: "#B6FF3B", toggle: true },
      "tr-3": { id: "tr-3", name: "Juno Chords", order: 2, color: "#FFB020", toggle: true },
      "tr-4": { id: "tr-4", name: "Velvet Pluck", order: 3, color: "#22E4FF", toggle: true },
      "tr-5": { id: "tr-5", name: "Horizon Lead", order: 4, color: "#38BDF8", toggle: true },
      "tr-6": { id: "tr-6", name: "Cathedral Pad", order: 5, color: "#9B6BFF", toggle: true },
    },
    blocks: {
      // Track 1: Studio Drums
      "mh-d1": { id: "mh-d1", patternId: "pat-mh-intro-perc", trackId: "tr-1", when: 8, offset: 0, duration: 8 },
      "mh-d2": { id: "mh-d2", patternId: "pat-mh-build-drums", trackId: "tr-1", when: 16, offset: 0, duration: 8 },
      "mh-d3": { id: "mh-d3", patternId: "pat-mh-build-drums", trackId: "tr-1", when: 24, offset: 0, duration: 8 },
      "mh-d4": { id: "mh-d4", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 32, offset: 0, duration: 4 },
      "mh-d5": { id: "mh-d5", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 36, offset: 0, duration: 4 },
      "mh-d6": { id: "mh-d6", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 40, offset: 0, duration: 4 },
      "mh-d7": { id: "mh-d7", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 44, offset: 0, duration: 4 },
      "mh-d8": { id: "mh-d8", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 48, offset: 0, duration: 4 },
      "mh-d9": { id: "mh-d9", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 52, offset: 0, duration: 4 },
      "mh-d10": { id: "mh-d10", patternId: "pat-mh-drop-drums", trackId: "tr-1", when: 56, offset: 0, duration: 4 },
      "mh-d11": { id: "mh-d11", patternId: "pat-mh-climax-fill", trackId: "tr-1", when: 60, offset: 0, duration: 4 },

      // Track 2: Moog Sub Bass
      "mh-b1": { id: "mh-b1", patternId: "pat-mh-bass-build", trackId: "tr-2", when: 16, offset: 0, duration: 16 },
      "mh-b2": { id: "mh-b2", patternId: "pat-mh-bass-drop", trackId: "tr-2", when: 32, offset: 0, duration: 16 },
      "mh-b3": { id: "mh-b3", patternId: "pat-mh-bass-drop", trackId: "tr-2", when: 48, offset: 0, duration: 16 },

      // Track 3: Juno Chords (starts on bar 1 for immediate real-world musical warmth!)
      "mh-c1": { id: "mh-c1", patternId: "pat-mh-chords", trackId: "tr-3", when: 0, offset: 0, duration: 16 },
      "mh-c2": { id: "mh-c2", patternId: "pat-mh-chords", trackId: "tr-3", when: 16, offset: 0, duration: 16 },
      "mh-c3": { id: "mh-c3", patternId: "pat-mh-chords", trackId: "tr-3", when: 32, offset: 0, duration: 16 },
      "mh-c4": { id: "mh-c4", patternId: "pat-mh-chords", trackId: "tr-3", when: 48, offset: 0, duration: 16 },

      // Track 4: Velvet Pluck
      "mh-pl1": { id: "mh-pl1", patternId: "pat-mh-pluck", trackId: "tr-4", when: 0, offset: 0, duration: 16 },
      "mh-pl2": { id: "mh-pl2", patternId: "pat-mh-pluck", trackId: "tr-4", when: 16, offset: 0, duration: 16 },
      "mh-pl3": { id: "mh-pl3", patternId: "pat-mh-pluck", trackId: "tr-4", when: 48, offset: 0, duration: 16 },

      // Track 5: Horizon Lead (enters on Mainstage Drop & Climax)
      "mh-l1": { id: "mh-l1", patternId: "pat-mh-lead", trackId: "tr-5", when: 32, offset: 0, duration: 16 },
      "mh-l2": { id: "mh-l2", patternId: "pat-mh-lead", trackId: "tr-5", when: 48, offset: 0, duration: 16 },

      // Track 6: Cathedral Pad
      "mh-p1": { id: "mh-p1", patternId: "pat-mh-pad", trackId: "tr-6", when: 0, offset: 0, duration: 16 },
      "mh-p2": { id: "mh-p2", patternId: "pat-mh-pad", trackId: "tr-6", when: 32, offset: 0, duration: 16 },
      "mh-p3": { id: "mh-p3", patternId: "pat-mh-pad", trackId: "tr-6", when: 48, offset: 0, duration: 16 },
    },
  };
}

/**
 * Second Real-World Studio Demo: "Velvet Lounge"
 * 116 BPM · F Minor · Deep Soulful House / Neo-Rhodes Groove (16 Bars)
 */
export function createVelvetLoungeSong(): GsSong {
  const song = createMidnightHorizonSong();
  song.id = "gs-velvet-lounge-116";
  song.name = "Velvet Lounge (Deep Rhodes House · 116)";
  song.bpm = 116;
  song.sections = [
    {
      id: "vl-intro",
      name: "01 · Warm Rhodes Intro",
      subtitle: "Silky Fm9–Dbmaj9 electric-piano chords & organic shaker shimmer",
      startBeat: 0,
      endBeat: 16,
      color: "#9B6BFF",
    },
    {
      id: "vl-groove",
      name: "02 · Pocket Groove",
      subtitle: "Warm deep house kick, natural clap & syncopated sub pocket",
      startBeat: 16,
      endBeat: 32,
      color: "#FFB020",
    },
    {
      id: "vl-main",
      name: "03 · Soulful Main",
      subtitle: "Full late-night club stack with lyrical lead & stereo tape delay",
      startBeat: 32,
      endBeat: 48,
      color: "#B6FF3B",
    },
    {
      id: "vl-climax",
      name: "04 · Late-Night Climax",
      subtitle: "Lush cathedral strings, floating Rhodes voicings & ride groove",
      startBeat: 48,
      endBeat: 64,
      color: "#22E4FF",
    },
  ];

  // Transpose melodic patterns +3 semitones (D minor -> F minor) & soften synth voicing into warm Rhodes/Neo-Soul feel
  for (const pat of Object.values(song.patterns)) {
    if (pat.type === "synth") {
      for (const k of Object.values(pat.keys)) {
        k.key += 3;
      }
    }
  }
  song.synths["syn-mh-chords"]!.name = "Warm Rhodes Electric";
  song.synths["syn-mh-chords"]!.oscillators = [
    { id: "osc-rh1", order: 0, type: "sine", detune: 0, fine: -4, pan: -0.3, gain: 0.78 },
    { id: "osc-rh2", order: 1, type: "triangle", detune: 12, fine: 4, pan: 0.3, gain: 0.34 },
    { id: "osc-rh3", order: 2, type: "sine", detune: 19, fine: 0, pan: 0, gain: 0.14 },
  ];
  song.synths["syn-mh-chords"]!.filter = { cutoff: 1900, resonance: 1.4, envMod: 0.32 };
  song.synths["syn-mh-chords"]!.env = { attack: 0.008, decay: 0.78, sustain: 0.32, release: 0.85 };
  song.effects["fx-mh-pluck-delay"]!.data.delayTime = 0.388; // Dotted-8th @ 116 BPM
  song.effects["fx-mh-lead-delay"]!.data.delayTime = 0.388;
  return song;
}

export interface DawSongTemplate {
  id: string;
  label: string;
  create: () => GsSong;
}

export const DAW_TEMPLATES: DawSongTemplate[] = [
  { id: "midnight", label: "Midnight Horizon (Melodic 124)", create: createMidnightHorizonSong },
  { id: "velvet", label: "Velvet Lounge (Deep House 116)", create: createVelvetLoungeSong },
  { id: "psy2026", label: "Solar Horizon (Psy 2026 · 140)", create: createPsytrance2026Song },
  { id: "berlin", label: "Midnight Grid (Techno 136)", create: createBerlinMidnightSong },
  { id: "goa", label: "Goa Psytrance (142)", create: createGoaPsytranceSong },
  { id: "dub", label: "Minimal Dub (124)", create: createMinimalDubSong },
  { id: "blank", label: "New Blank Song", create: createBlankSong },
];
