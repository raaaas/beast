import type { LPCategory, LPSampleDef } from "./types";

export interface LPCategoryDef {
  id: LPCategory;
  label: string;
}

export const CATEGORIES: readonly LPCategoryDef[] = [
  { id: "kicks", label: "KICKS" },
  { id: "snares", label: "SNARES" },
  { id: "hats", label: "HATS" },
  { id: "perc", label: "PERC" },
  { id: "bass", label: "BASS" },
  { id: "melodic", label: "MELODIC" },
  { id: "fx", label: "FX" },
  { id: "vox", label: "VOX" },
  { id: "loops", label: "LOOPS" },
];

const COLORS: Record<LPCategory, string> = {
  kicks: "#ff3b4e",
  snares: "#ff7a1a",
  hats: "#ffb020",
  perc: "#b6ff3b",
  bass: "#00e68a",
  melodic: "#22e4ff",
  fx: "#9b6bff",
  vox: "#ff2e9a",
  loops: "#4d7cff",
};

const DEFS: Array<[string, string, LPCategory, string, number]> = [
  ["kick-909", "KICK 909", "kicks", "kick", 0.4],
  ["kick-deep", "KICK DEEP", "kicks", "kick-deep", 0.5],
  ["kick-click", "KICK CLICK", "kicks", "kick-click", 0.3],
  ["kick-sub", "KICK SUB", "kicks", "kick-sub", 0.6],
  ["snare-909", "SNARE 909", "snares", "snare", 0.25],
  ["snare-tight", "SNARE TIGHT", "snares", "snare-tight", 0.2],
  ["clap", "CLAP", "snares", "clap", 0.3],
  ["rim", "RIM", "snares", "rim", 0.12],
  ["hat-closed", "HAT CLOSED", "hats", "hat-closed", 0.08],
  ["hat-open", "HAT OPEN", "hats", "hat-open", 0.35],
  ["ride", "RIDE", "hats", "ride", 0.4],
  ["crash", "CRASH", "hats", "crash", 1.2],
  ["shaker", "SHAKER", "perc", "shaker", 0.15],
  ["conga", "CONGA", "perc", "conga", 0.22],
  ["cowbell", "COWBELL", "perc", "cowbell", 0.25],
  ["tambourine", "TAMBOURINE", "perc", "tambourine", 0.2],
  ["bass-sub", "BASS SUB", "bass", "bass-sub", 0.6],
  ["bass-acid", "BASS ACID", "bass", "bass-acid", 0.35],
  ["bass-reese", "BASS REESE", "bass", "bass-reese", 0.8],
  ["pad-warm", "PAD WARM", "melodic", "pad-warm", 1.4],
  ["pluck", "PLUCK", "melodic", "pluck", 0.35],
  ["bell", "BELL", "melodic", "bell", 1.1],
  ["riser", "RISER", "fx", "riser", 1.8],
  ["impact", "IMPACT", "fx", "impact", 0.9],
  ["sweep", "SWEEP", "fx", "sweep", 1.2],
  ["vox-ah", "VOX AH", "vox", "vox-ah", 0.8],
  ["vox-chop", "VOX CHOP", "vox", "vox-chop", 0.3],
  ["break-loop", "BREAK LOOP", "loops", "loop-break", 1.0],
  ["house-loop", "HOUSE LOOP", "loops", "loop-house", 1.0],
];

const LIBRARY: LPSampleDef[] = DEFS.map(([id, name, category, synthId, duration]) => ({
  id,
  name,
  category,
  duration,
  color: COLORS[category],
  source: "synth",
  synthId,
}));

const BY_ID = new Map(LIBRARY.map((sample) => [sample.id, sample]));

/** The built-in, fully offline synth bank. Pack samples can be appended later. */
export function getLibrary(): readonly LPSampleDef[] {
  return LIBRARY;
}

export function getSample(id: string | null): LPSampleDef | undefined {
  return id ? BY_ID.get(id) : undefined;
}
