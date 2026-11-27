import type { DrumsModel, MonoModel, VisualModel } from "../../state/types";
import { MONO_PRESETS, cloneModel } from "./presets";

export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(probability: number): boolean;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)]!,
    chance: (probability) => next() < probability,
  };
}

const DRUM_SAMPLES = ["sbd", "white", "pink", "brown"] as const;
const WAVES = ["sawtooth", "square", "triangle"] as const;
const LFO_SHAPES = ["sine", "saw", "square"] as const;

export function randomDrums(rng: Rng): DrumsModel {
  const steps = rng.chance(0.5) ? 16 : 32;
  const laneCount = rng.int(2, 4);
  const lanes = Array.from({ length: laneCount }, (_, laneIndex) => {
    const density = laneIndex === 0 ? 0.55 : 0.18 + rng.next() * 0.35;
    const hits = Array.from({ length: steps }, (_, step) => {
      if (laneIndex === 0 && step === 0) return 2 as const;
      if (!rng.chance(density)) return 0 as const;
      return (rng.chance(0.25) ? 2 : 1) as 0 | 1 | 2;
    });
    return {
      sample: DRUM_SAMPLES[laneIndex % DRUM_SAMPLES.length]!,
      hits,
      prob: laneIndex === 0 ? undefined : Array.from({ length: steps }, () => 0.85 + rng.next() * 0.15),
    };
  });
  return { type: "drums", steps, swing: Number((rng.next() * 0.35).toFixed(3)), lanes };
}

export function randomMono(rng: Rng, base?: MonoModel): MonoModel {
  const template = cloneModel(base ?? MONO_PRESETS["ACID 303"]!);
  const notes: MonoModel["notes"] = [];
  let step = 0;
  while (step < template.steps) {
    if (rng.chance(0.55)) {
      const len = rng.int(1, Math.min(3, template.steps - step));
      notes.push({
        step,
        degree: rng.int(-3, 10),
        len,
        accent: rng.chance(0.3),
      });
      step += len;
    } else {
      step += 1;
    }
  }
  if (notes.length === 0) notes.push({ step: 0, degree: 0, len: 1, accent: true });

  return {
    ...template,
    notes,
    transpose: template.transpose,
    detuneCents: rng.chance(0.2) ? rng.int(-20, 20) : 0,
    synth: {
      wave: rng.pick(WAVES),
      cutoff: rng.int(250, 3200),
      resonance: rng.int(1, 16),
      envMod: Number((rng.next() * 0.8).toFixed(2)),
      decay: Number((0.06 + rng.next() * 0.4).toFixed(2)),
      distort: Number((rng.next() * 0.3).toFixed(2)),
      gain: Number((0.55 + rng.next() * 0.35).toFixed(2)),
      lfo: rng.chance(0.4)
        ? {
            target: "cutoff",
            shape: rng.pick(LFO_SHAPES),
            rate: Number((0.25 + rng.next() * 6).toFixed(2)),
            depth: Number((0.1 + rng.next() * 0.5).toFixed(2)),
          }
        : undefined,
    },
  };
}

export function randomModel(rng: Rng, kind: "drums" | "mono", base?: MonoModel): VisualModel {
  return kind === "drums" ? randomDrums(rng) : randomMono(rng, base);
}

export function dice(model: VisualModel, rng: Rng = createRng(Date.now() >>> 0)): VisualModel {
  return model.type === "drums" ? randomDrums(rng) : randomMono(rng, model);
}
