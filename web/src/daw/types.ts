export type GsOscType = "sine" | "triangle" | "sawtooth" | "square";

export type GsFilterType = "lowpass" | "highpass" | "bandpass" | "peaking";

export type GsEffectType = "filter" | "delay" | "reverb" | "distortion";

export type GsLfoTarget = "cutoff" | "pitch" | "gain";

export interface GsOscillator {
  id: string;
  order: number;
  type: GsOscType;
  /** Pitch offset in semitones (-24..+24) */
  detune: number;
  /** Fine detune in cents (-50..+50) */
  fine: number;
  /** Stereo pan (-1..+1) */
  pan: number;
  /** Relative gain (0..1) */
  gain: number;
}

export interface GsEnvelope {
  /** Seconds (0.002..2) */
  attack: number;
  /** Seconds (0.01..2) */
  decay: number;
  /** Level (0..1) */
  sustain: number;
  /** Seconds (0.01..3) */
  release: number;
}

export interface GsSynthFilter {
  /** Cutoff frequency in Hz (80..18000) */
  cutoff: number;
  /** Filter resonance Q (0.5..20) */
  resonance: number;
  /** Envelope modulation depth (0..1) */
  envMod: number;
}

export interface GsLfo {
  toggle: boolean;
  type: GsOscType;
  /** Rate in Hz (0.1..20) */
  rate: number;
  /** Depth (0..1) */
  amp: number;
  target: GsLfoTarget;
}

export interface GsSynth {
  id: string;
  name: string;
  dest: string;
  color: string;
  oscillators: GsOscillator[];
  env: GsEnvelope;
  filter: GsSynthFilter;
  lfo: GsLfo;
}

export interface GsChannel {
  id: string;
  name: string;
  order: number;
  color: string;
  /** 0..1.25 linear gain */
  gain: number;
  /** -1..+1 stereo pan */
  pan: number;
  /** true = active, false = muted (GridSound convention) */
  toggle: boolean;
  solo: boolean;
  /** Destination channel id ("main" or "" for master) */
  dest: string;
}

export interface GsEffect {
  id: string;
  dest: string;
  order: number;
  type: GsEffectType;
  toggle: boolean;
  data: {
    // Filter
    filterType?: GsFilterType;
    frequency?: number;
    Q?: number;
    gain?: number;
    // Delay
    delayTime?: number;
    feedback?: number;
    // Reverb
    decay?: number;
    // Distortion
    drive?: number;
    // Wet/Dry mix (0..1)
    mix?: number;
  };
}

export interface GsKey {
  id: string;
  /** MIDI note number (24..96) or GM drum note (36, 38, 39, 42, 45, 46, 49, 51) */
  key: number;
  /** Start time within pattern in beats (0..pattern.duration) */
  when: number;
  /** Duration in beats (e.g., 0.25 = 16th note) */
  duration: number;
  /** Velocity / gain (0.05..1) */
  gain: number;
  /** Stereo pan (-1..+1) */
  pan: number;
  /** Normalized per-note lowpass brightness (0..1, 1 = wide open) */
  lowpass: number;
  /** Normalized per-note highpass cut (0..1, 0 = off) */
  highpass: number;
}

export interface GsPattern {
  id: string;
  name: string;
  type: "synth" | "drums";
  /** Synth id for synth patterns, or "drums" for drum patterns */
  synthId: string;
  /** Mixer channel id */
  dest: string;
  /** Pattern length in beats (4 = 1 bar, 8 = 2 bars, 16 = 4 bars) */
  duration: number;
  color: string;
  keys: Record<string, GsKey>;
}

export interface GsTrack {
  id: string;
  name: string;
  order: number;
  color: string;
  /** true = active, false = muted */
  toggle: boolean;
}

export interface GsBlock {
  id: string;
  patternId: string;
  trackId: string;
  /** Start beat on song timeline */
  when: number;
  /** Pattern offset in beats */
  offset: number;
  /** Rendered block length in beats */
  duration: number;
}

export interface GsSection {
  id: string;
  name: string;
  subtitle: string;
  startBeat: number;
  endBeat: number;
  color: string;
}

export interface GsSong {
  format: "gridsound-beast";
  version: 1;
  id: string;
  name: string;
  bpm: number;
  beatsPerMeasure: number;
  stepsPerBeat: number;
  /** Total song length in beats */
  duration: number;
  loopA: number | null;
  loopB: number | null;
  sections?: GsSection[];
  synths: Record<string, GsSynth>;
  channels: Record<string, GsChannel>;
  effects: Record<string, GsEffect>;
  patterns: Record<string, GsPattern>;
  tracks: Record<string, GsTrack>;
  blocks: Record<string, GsBlock>;
}

export type DawPlaybackMode = "song" | "pattern";

export type KeyParamMode = "gain" | "pan" | "lowpass" | "highpass";

export interface DrumRowSpec {
  midi: number;
  name: string;
  short: string;
  color: string;
}

export const DAW_DRUM_ROWS: DrumRowSpec[] = [
  { midi: 51, name: "Ride Cymbal", short: "RIDE", color: "#22E4FF" },
  { midi: 49, name: "Rim / Shaker", short: "PERC", color: "#9B6BFF" },
  { midi: 46, name: "Open Hat", short: "OHAT", color: "#FFB020" },
  { midi: 42, name: "Closed Hat", short: "CHAT", color: "#FFB020" },
  { midi: 45, name: "Floor Tom", short: "TOM", color: "#22E4FF" },
  { midi: 39, name: "Hand Clap", short: "CLAP", color: "#FF2E9A" },
  { midi: 38, name: "Studio Snare", short: "SNR", color: "#FF2E9A" },
  { midi: 36, name: "Studio Kick", short: "KICK", color: "#B6FF3B" },
];

export const DAW_GROUP_COLORS = [
  "#FF2E9A", // Drums Magenta
  "#B6FF3B", // Bass Lime
  "#22E4FF", // Synth Cyan
  "#9B6BFF", // Pad/FX Violet
  "#FFB020", // Sample Amber
] as const;
