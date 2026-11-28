import { getLibrary } from "./library";
import type { LPLayout, LPMasterFx, LPPad } from "./types";

const STORAGE_KEY = "beast-launchpad-v1";
const DEFAULT_FX: LPMasterFx = { filter: 1, reverb: 0, delay: 0, drive: 0, stutter: false };

function defaultPad(index: number): LPPad {
  const sample = getLibrary()[index];
  const empty = !sample;
  return {
    id: `p${index}`,
    index,
    label: empty ? "" : sample.name.slice(0, 10).toUpperCase(),
    sampleId: empty ? null : sample.id,
    mode: sample?.category === "loops" ? "loop" : "oneshot",
    quantize: "bar",
    gain: 0.9,
    pitch: 0,
    reverse: false,
    cutoff: 1,
    reverb: 0.12,
    delay: 0,
    color: sample?.color ?? "#4d7cff",
  };
}

export function defaultLayout(): LPLayout {
  return {
    version: 1,
    bpm: 128,
    pads: Array.from({ length: 64 }, (_, index) => defaultPad(index)),
    masterFx: { ...DEFAULT_FX },
  };
}

function validLayout(value: unknown): value is LPLayout {
  if (!value || typeof value !== "object") return false;
  const layout = value as LPLayout;
  return (
    layout.version === 1 &&
    typeof layout.bpm === "number" &&
    Array.isArray(layout.pads) &&
    layout.pads.length === 64 &&
    !!layout.masterFx
  );
}

export function loadLayout(): LPLayout {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return defaultLayout();
    const parsed: unknown = JSON.parse(raw);
    return validLayout(parsed) ? parsed : defaultLayout();
  } catch {
    return defaultLayout();
  }
}

export function saveLayout(layout: LPLayout): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Private mode or full storage: the in-memory layout still works.
  }
}
