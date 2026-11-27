import type { MonoModel } from "../../state/types";

export interface ScaleDef {
  name: string;
  label: string;
  intervals: readonly number[];
}

export const SCALES: readonly ScaleDef[] = [
  { name: "minor", label: "MINOR", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { name: "major", label: "MAJOR", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { name: "dorian", label: "DORIAN", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { name: "phrygian", label: "PHRYGIAN", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { name: "harmonic minor", label: "HARMONIC MINOR", intervals: [0, 2, 3, 5, 7, 8, 11] },
  { name: "double harmonic", label: "DOUBLE HARMONIC", intervals: [0, 1, 4, 5, 7, 8, 11] },
  { name: "locrian", label: "LOCRIAN", intervals: [0, 1, 3, 5, 6, 8, 10] },
  { name: "chromatic", label: "CHROMATIC", intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export const ROOTS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

const PITCH_CLASS: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5,
  "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

export function scaleDef(name: string): ScaleDef {
  return SCALES.find((scale) => scale.name === name) ?? SCALES[0]!;
}

export function pitchClass(root: string): number {
  const cleaned = root.trim().replace(/[0-9]+$/, "");
  return PITCH_CLASS[cleaned] ?? PITCH_CLASS[cleaned[0]?.toUpperCase() ?? "C"] ?? 0;
}

/** Strudel scale string; colons replace the spaces in "harmonic minor". */
export function scaleString(model: MonoModel): string {
  // Tonal names this scale "double harmonic major"; the UI keeps the spec name.
  const name = scaleDef(model.scale).name === "double harmonic" ? "double harmonic major" : scaleDef(model.scale).name;
  return `${model.root}${model.octave}:${name.replaceAll(" ", ":")}`;
}

export function degreeToMidi(model: MonoModel, degree: number): number {
  const intervals = scaleDef(model.scale).intervals;
  const step = Math.trunc(degree);
  const octaveOffset = Math.floor(step / intervals.length);
  const index = ((step % intervals.length) + intervals.length) % intervals.length;
  const rootMidi = 12 * (model.octave + 1) + pitchClass(model.root);
  return rootMidi + intervals[index]! + 12 * octaveOffset + model.transpose;
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  return `${ROOTS[pc]}${Math.floor(rounded / 12) - 1}`;
}

export function midiToFreq(midi: number, a4: 432 | 440, detuneCents: number): number {
  return a4 * 2 ** ((midi - 69) / 12) * 2 ** (detuneCents / 1200);
}

/** Scale lock blocks out-of-scale keys; unlocked still allows audition. */
export function keyAllowed(degree: number | null, scaleLock: boolean): boolean {
  return degree !== null || !scaleLock;
}

/** Scale degree for a chromatic MIDI key, or null when outside the scale. */
export function midiToDegree(model: MonoModel, midi: number): number | null {
  const intervals = scaleDef(model.scale).intervals;
  const rootMidi = 12 * (model.octave + 1) + pitchClass(model.root);
  const relative = midi - rootMidi - model.transpose;
  const semitone = ((relative % 12) + 12) % 12;
  const index = intervals.indexOf(semitone);
  if (index < 0) return null;
  const octaveOffset = Math.floor(relative / 12);
  return index + intervals.length * octaveOffset;
}

/** 24 chromatic keys starting at the model root (two octaves). */
export function keyboardKeys(model: MonoModel): { midi: number; label: string; degree: number | null }[] {
  const start = 12 * (model.octave + 1) + pitchClass(model.root);
  return Array.from({ length: 24 }, (_, index) => {
    const midi = start + index;
    return { midi, label: midiToNoteName(midi), degree: midiToDegree(model, midi) };
  });
}

/** A4 tuning as cents relative to 440 Hz (432 => -31.77 c). */
export function a4OffsetCents(a4: 432 | 440): number {
  return 1200 * Math.log2(a4 / 440);
}
