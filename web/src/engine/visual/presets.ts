import type { DrumsModel, MonoModel, VisualModel } from "../../state/types";

function hits(steps: number, indices: number[], accents: number[] = []): (0 | 1 | 2)[] {
  const result: (0 | 1 | 2)[] = Array.from({ length: steps }, () => 0);
  for (const index of indices) result[index] = accents.includes(index) ? 2 : 1;
  return result;
}

function drums(
  lanes: { sample: string; indices: number[]; accents?: number[] }[],
  swing = 0,
): DrumsModel {
  return {
    type: "drums",
    steps: 16,
    swing,
    lanes: lanes.map((lane) => ({ sample: lane.sample, hits: hits(16, lane.indices, lane.accents) })),
  };
}

export const DRUM_PRESETS: Record<string, DrumsModel> = {
  "4X4": drums(
    [
      { sample: "sbd", indices: [0, 4, 8, 12], accents: [0, 8] },
      { sample: "white", indices: [2, 6, 10, 14] },
      { sample: "pink", indices: [4, 12] },
    ],
    0.08,
  ),
  "OFFBEAT HATS": drums([
    { sample: "sbd", indices: [0, 8] },
    { sample: "white", indices: [2, 6, 10, 14], accents: [6, 14] },
    { sample: "white", indices: [0, 4, 8, 12] },
  ]),
  "PSY KICK": drums(
    [
      { sample: "sbd", indices: [0, 4, 8, 12], accents: [0, 4, 8, 12] },
      { sample: "white", indices: [2, 6, 10, 14] },
    ],
    0.18,
  ),
  BREAK: drums([
    { sample: "sbd", indices: [0, 10] },
    { sample: "white", indices: [4, 12], accents: [4, 12] },
    { sample: "white", indices: [2, 6, 10, 14] },
    { sample: "pink", indices: [7, 15] },
  ]),
};

function mono(patch: Partial<MonoModel>): MonoModel {
  return {
    type: "mono",
    steps: 16,
    root: "F",
    scale: "minor",
    octave: 2,
    transpose: 0,
    detuneCents: 0,
    a4: 440,
    notes: [],
    synth: {
      wave: "sawtooth",
      cutoff: 900,
      resonance: 9,
      envMod: 0.4,
      decay: 0.12,
      distort: 0.1,
      gain: 0.8,
    },
    ...patch,
  };
}

export const MONO_PRESETS: Record<string, MonoModel> = {
  "ACID 303": mono({
    notes: [
      { step: 0, degree: 0, len: 1, accent: true },
      { step: 2, degree: 0, len: 1 },
      { step: 4, degree: 3, len: 1 },
      { step: 6, degree: 5, len: 1, accent: true },
      { step: 8, degree: 0, len: 1 },
      { step: 10, degree: 7, len: 1 },
      { step: 12, degree: 5, len: 1 },
      { step: 14, degree: 3, len: 1, accent: true },
    ],
    synth: { wave: "sawtooth", cutoff: 900, resonance: 12, envMod: 0.55, decay: 0.12, distort: 0.2, gain: 0.8 },
  }),
  "ROLLING PSY": mono({
    octave: 1,
    notes: [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map((step) => ({
      step,
      degree: 0,
      len: 1,
      accent: step % 4 === 3,
    })),
    synth: { wave: "sawtooth", cutoff: 700, resonance: 8, envMod: 0.35, decay: 0.08, distort: 0.15, gain: 0.75 },
  }),
  SUB: mono({
    octave: 1,
    notes: [{ step: 0, degree: 0, len: 16 }],
    synth: { wave: "triangle", cutoff: 180, resonance: 1, envMod: 0.1, decay: 0.6, distort: 0, gain: 0.85 },
  }),
  REESE: mono({
    octave: 1,
    detuneCents: 14,
    notes: [{ step: 0, degree: 0, len: 16 }],
    synth: {
      wave: "sawtooth",
      cutoff: 420,
      resonance: 4,
      envMod: 0.2,
      decay: 0.4,
      distort: 0.1,
      gain: 0.7,
      lfo: { target: "cutoff", shape: "sine", rate: 0.25, depth: 0.2 },
    },
  }),
};

export function cloneModel<T extends VisualModel>(model: T): T {
  return JSON.parse(JSON.stringify(model)) as T;
}

export function defaultPresetForGroup(group: string): VisualModel {
  if (group === "drums" || group === "sample") return cloneModel(DRUM_PRESETS["4X4"]!);
  if (group === "bass") return cloneModel(MONO_PRESETS["ACID 303"]!);
  if (group === "synth" || group === "ai") return cloneModel(MONO_PRESETS["REESE"]!);
  return cloneModel(DRUM_PRESETS["BREAK"]!);
}
