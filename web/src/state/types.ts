// BEAST core data model (spec section 4). Types only in M0; behavior lands
// with its milestone. Keep this file the single source of truth for shapes.

export type Group = "drums" | "bass" | "synth" | "sample" | "fx" | "ai";
export type PadMode = "loop" | "oneshot" | "toggle" | "hold";
export type Quantize = "cycle" | "half" | "beat" | "now";

export interface Pad {
  id: string;
  /** 0..7 — column is the group lane. */
  col: number;
  /** 0..5 */
  row: number;
  /** max 10 chars */
  label: string;
  group: Group;
  kind: "code" | "sample" | "stem";
  /** ONE Strudel pattern expression. No "$:" prefix, no semicolons. */
  code: string;
  mode: PadMode;
  quantize: Quantize;
  /** AI may not change it. */
  locked: boolean;
  aiTouched: boolean;
  /** pack/sample id when kind is sample or stem */
  sampleRef?: string;
  /** who owns the truth: the visual model or the code text */
  source: "visual" | "code";
  /** present when source is "visual" (M2b) */
  visual?: VisualModel;
  /** hash of the code that toCode() last generated */
  visualHash?: string;
}

export interface Scene {
  id: string;
  name: string;
  /** row launches that row */
  row: number;
}

/** One per column. */
export interface Channel {
  col: number;
  gain: number;
  pan: number;
  lpf: number;
  muted: boolean;
  solo: boolean;
  aiAllowed: boolean;
}

export interface Master {
  bpm: number;
  volume: number;
  filter: number;
  reverb: number;
}

export interface Project {
  version: 1;
  pads: Pad[];
  scenes: Scene[];
  channels: Channel[];
  master: Master;
  /** optional global Strudel code */
  masterCode: string;
  safeLoopPadId: string | null;
  /** M8 accessibility: turns off AI gradient animation and glow pulsing. */
  reduceMotion: boolean;
}

// ---- M2b visual model types (declared now so the shape is fixed early) ----

export interface DrumsLane {
  sample: string;
  bank?: string;
  /** 0 off, 1 on, 2 accent */
  hits: (0 | 1 | 2)[];
  prob?: number[];
}

export interface DrumsModel {
  type: "drums";
  steps: 16 | 32;
  /** 0..1 */
  swing: number;
  lanes: DrumsLane[];
}

export interface MonoNote {
  step: number;
  /** scale degree; may be negative or above 7 */
  degree: number;
  len: number;
  accent?: boolean;
  slide?: boolean;
}

export interface MonoSynth {
  wave: "sawtooth" | "square" | "triangle";
  cutoff: number;
  resonance: number;
  envMod: number;
  decay: number;
  distort: number;
  gain: number;
  lfo?: {
    target: "cutoff";
    shape: "sine" | "saw" | "square" | "random";
    rate: number;
    depth: number;
  };
}

export interface MonoModel {
  type: "mono";
  steps: 16 | 32;
  root: string;
  scale: string;
  octave: number;
  /** transpose in semitones */
  transpose: number;
  detuneCents: number;
  a4: 432 | 440;
  notes: MonoNote[];
  synth: MonoSynth;
}

export type VisualModel = DrumsModel | MonoModel;
