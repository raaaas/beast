// LAUNCHPAD contract — the single source of truth for the launchpad feature.
// Engine (engine.ts, synth.ts, library.ts, store.ts) and UI (ui/launchpad/*)
// BOTH implement against these types. Do not drift.

export type LPMode = "loop" | "oneshot" | "hold";
export type LPQuantize = "bar" | "half" | "beat" | "off";
/** per-pad filter shape: lp = classic dark sweep, hp = opening sweep */
export type LPFilterType = "lp" | "hp";
export type LPCategory =
  | "kicks"
  | "snares"
  | "hats"
  | "perc"
  | "bass"
  | "melodic"
  | "fx"
  | "vox"
  | "loops"
  /** user-imported sounds (engine.registerUserSample) */
  | "user";

export type LPGenre = "techno" | "psytrance" | "psycho" | "acid";

/** A sound in the library. Every sample is either synthesized in-browser (always available, no network) or imported from a pack. */
export interface LPSampleDef {
  id: string;
  name: string;
  category: LPCategory;
  genre?: LPGenre;
  description?: string;
  /** seconds — filled after synthesis/load */
  duration: number;
  /** default pad color (css color string) */
  color: string;
  source: "synth" | "pack";
  /** generator id in synth.ts when source==="synth" */
  synthId?: string;
  /** pack sample reference when source==="pack" (resolved via library.ts) */
  sampleRef?: string;
}

/** One of the 64 grid pads. */
export interface LPPad {
  id: string; // "p0".."p63"
  index: number; // 0..63, row-major: index = row*8+col
  label: string; // max 10 chars, uppercase
  sampleId: string | null;
  mode: LPMode;
  quantize: LPQuantize;
  /** 0..1.5 */
  gain: number;
  /** semitones, -12..+12 */
  pitch: number;
  /** play the sample backwards */
  reverse: boolean;
  /** 0..1 — 1 = wide open, 0 = darkest (~120Hz) */
  cutoff: number;
  /** filter shape the cutoff knob drives (default "lp") */
  filterType: LPFilterType;
  /** -1..1 stereo position, 0 = center */
  pan: number;
  /** seconds — 0 = ring forever (no gate); > 0 chokes the voice after `decay` s */
  decay: number;
  /** 0..1 reverb send */
  reverb: number;
  /** 0..1 delay send */
  delay: number;
  /** css color */
  color: string;
}

export interface LPMasterFx {
  /** 0..1 — 1 = open */
  filter: number;
  /** 0..1 wet */
  reverb: number;
  /** 0..1 wet */
  delay: number;
  /** 0..1 waveshaper drive */
  drive: number;
  /** stutter engaged (held by an FX touchpad) — hard gate at 1/8-beat rate */
  stutter: boolean;
  /** volume gate FX — hard gate at 1/4-beat rate, independent of stutter */
  gate: boolean;
  /** -1..1 master stereo position, 0 = center */
  pan: number;
}

export interface LPLayout {
  version: 1;
  bpm: number;
  pads: LPPad[]; // exactly 64
  masterFx: LPMasterFx;
}

/** Beat position snapshot the engine emits. */
export interface LPBeat {
  bar: number;
  beat: number; // 0..3 within the bar
  /** 0..1 position within the current beat */
  pos: number;
}

/** Public engine API the UI is allowed to touch. */
export interface LaunchpadEngineApi {
  /** create AudioContext, FX graph, synthesize the sample bank */
  init(): Promise<void>;
  /** true after init */
  isReady(): boolean;
  setBpm(bpm: number): void;
  getBpm(): number;
  /** tap → trigger a one-shot/hold pad NOW (polyphonic, never queued) */
  triggerPad(pad: LPPad, sample: LPSampleDef): void;
  /** release a hold pad */
  releasePad(padId: string): void;
  /** queue/stop a loop pad on the beat grid */
  launchPad(pad: LPPad, sample: LPSampleDef): void;
  /** stop a loop pad (quantized) */
  stopPad(padId: string): void;
  /** panic — kill everything instantly */
  stopAll(): void;
  isPadPlaying(padId: string): boolean;
  /** audible-while-playing loop pads get a progress 0..1 for UI */
  padProgress(padId: string): number;
  setMasterFx(patch: Partial<LPMasterFx>): void;
  getMasterFx(): LPMasterFx;
  /** master output volume 0..1.5 */
  setMasterVolume(v: number): void;
  getMasterVolume(): number;
  onBeat(cb: (beat: LPBeat) => void): () => void;
  onPadState(cb: (padId: string, playing: boolean) => void): () => void;
  /** resume a suspended AudioContext inside a user gesture */
  resume(): Promise<void>;
  /** audition any sample immediately (library browser preview) */
  preview(sample: LPSampleDef, gain?: number): void;
  /** add a user-imported sample: registers it in the library, persists it, returns its def */
  registerUserSample(name: string, buffer: AudioBuffer): LPSampleDef;
  /** remove a user sample (library + persisted copy) */
  deleteUserSample(id: string): void;
  /** the user-imported samples currently registered */
  userSamples(): LPSampleDef[];
}
