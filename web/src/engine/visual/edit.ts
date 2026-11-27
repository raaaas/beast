import type { DrumsModel, MonoModel } from "../../state/types";

export function resize(model: DrumsModel, steps: 16 | 32): DrumsModel {
  return {
    ...model,
    steps,
    lanes: model.lanes.map((lane) => ({
      ...lane,
      hits: Array.from({ length: steps }, (_, index) => lane.hits[index] ?? 0),
      prob: lane.prob
        ? Array.from({ length: steps }, (_, index) => lane.prob?.[index] ?? 1)
        : undefined,
    })),
  };
}

export function toggleHit(model: DrumsModel, laneIndex: number, step: number): DrumsModel {
  return {
    ...model,
    lanes: model.lanes.map((lane, index) =>
      index === laneIndex
        ? {
            ...lane,
            hits: lane.hits.map((hit, position) =>
              position === step ? (((hit + 1) % 3) as 0 | 1 | 2) : hit,
            ),
          }
        : lane,
    ),
  };
}

export function setLaneSample(model: DrumsModel, laneIndex: number, sample: string): DrumsModel {
  return {
    ...model,
    lanes: model.lanes.map((lane, index) => (index === laneIndex ? { ...lane, sample } : lane)),
  };
}

export function setLaneProbability(model: DrumsModel, laneIndex: number, keep: number): DrumsModel {
  return {
    ...model,
    lanes: model.lanes.map((lane, index) =>
      index === laneIndex
        ? { ...lane, prob: Array.from({ length: model.steps }, () => keep) }
        : lane,
    ),
  };
}

export function snapStep(pos: number, steps: number): number {
  const wrapped = ((pos % 1) + 1) % 1;
  return Math.round(wrapped * steps) % steps;
}

export function putNote(model: MonoModel, step: number, degree: number, len = 1): MonoModel {
  const clampedStep = Math.max(0, Math.min(model.steps - 1, Math.round(step)));
  const others = model.notes.filter((note) => note.step !== clampedStep);
  return {
    ...model,
    notes: [...others, { step: clampedStep, degree: Math.round(degree), len: Math.max(1, Math.round(len)) }].sort(
      (a, b) => a.step - b.step,
    ),
  };
}

export function removeNote(model: MonoModel, step: number): MonoModel {
  return { ...model, notes: model.notes.filter((note) => note.step !== step) };
}

export function recordNote(
  model: MonoModel,
  degree: number,
  mode: "step" | "live",
  cursor: number,
  pos: number,
): { model: MonoModel; cursor: number } {
  const step = mode === "step" ? cursor : snapStep(pos, model.steps);
  return {
    model: putNote(model, step, degree, 1),
    cursor: mode === "step" ? (step + 1) % model.steps : cursor,
  };
}
