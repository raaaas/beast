import type { DrumsModel } from "../../state/types";

function fmt(value: number, digits = 3): string {
  return String(Number(value.toFixed(digits)));
}

function hitMask(model: DrumsModel, laneIndex: number): string {
  const lane = model.lanes[laneIndex];
  if (!lane) return "";
  return Array.from({ length: model.steps }, (_, step) => (lane.hits[step] ? "x" : "~")).join(" ");
}

function gainPattern(model: DrumsModel, laneIndex: number): string {
  const lane = model.lanes[laneIndex];
  if (!lane) return "";
  return Array.from({ length: model.steps }, (_, step) => (lane.hits[step] === 2 ? "1" : "0.7")).join(" ");
}

function probabilityPattern(model: DrumsModel, laneIndex: number): string | null {
  const lane = model.lanes[laneIndex];
  if (!lane?.prob) return null;
  const values = Array.from({ length: model.steps }, (_, step) => {
    const keep = lane.prob?.[step] ?? 1;
    return fmt(1 - Math.min(1, Math.max(0, keep)));
  });
  return values.some((value) => Number(value) > 0) ? values.join(" ") : null;
}

function laneCode(model: DrumsModel, index: number): string {
  const lane = model.lanes[index];
  if (!lane) return "";
  const hasHit = lane.hits.slice(0, model.steps).some((hit) => hit !== 0);
  if (!hasHit) return "";
  const hasAccent = lane.hits.slice(0, model.steps).some((hit) => hit === 2);
  let code = `s("${lane.sample}").struct("${hitMask(model, index)}")`;
  if (hasAccent) code += `.gain("${gainPattern(model, index)}")`;
  else code += ".gain(0.8)";
  const prob = probabilityPattern(model, index);
  if (prob) code += `.degradeBy("${prob}")`;
  if (lane.bank) code += `.bank("${lane.bank}")`;
  return code;
}

export function drumsBody(model: DrumsModel): string {
  const lanes = model.lanes.map((_, index) => laneCode(model, index)).filter(Boolean);
  if (lanes.length === 0) return "silence";
  let code = `stack(${lanes.join(", ")})`;
  if (model.swing > 0.001) code += `.swingBy(${fmt(model.swing)}, 4)`;
  return code;
}
