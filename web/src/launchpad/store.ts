// LAUNCHPAD layout store — localStorage persistence keyed "beast.launchpad.v1".
// Corrupt/hand-edited data degrades gracefully: bad values are clamped or
// replaced, unfixable layouts fall back to defaultLayout().

import type { LPMasterFx, LPMode, LPPad, LPLayout, LPQuantize } from "./types";
import { categoryColor, getSample, LEGACY_COLORS } from "./library";

const KEY = "beast.launchpad.v1";
const PAD_COUNT = 64;

function makePad(
  index: number,
  sampleId: string | null,
  label: string,
  mode: LPMode,
  quantize: LPQuantize,
  color: string,
): LPPad {
  const isLoop = mode === "loop";
  return {
    id: `p${index}`,
    index,
    label,
    sampleId,
    mode,
    quantize,
    gain: 0.9,
    pitch: 0,
    reverse: false,
    cutoff: 1,
    filterType: "lp",
    pan: 0,
    decay: 0,
    reverb: isLoop ? 0.12 : 0.08,
    delay: isLoop ? 0.08 : 0.05,
    color,
  };
}

/** pad seeds per row: sampleId or null for an empty pad */
const ROWS: { mode: LPMode; quantize: LPQuantize; seeds: (string | null)[] }[] = [
  // row 0: kicks
  { mode: "oneshot", quantize: "off", seeds: ["kickSub", "kickDstr", "kick808", "kickClick", "kickLofi", "kickPunch", "kickDeep", null] },
  // row 1: snares / claps
  { mode: "oneshot", quantize: "off", seeds: ["snareNoise", "snareTight", "snareFat", "snareRim", "snareClap", "snareSide", "snareBrk", null] },
  // row 2: hats
  { mode: "oneshot", quantize: "off", seeds: ["hatCls", "hatOpen", "hatMetal", "hatShaker", "hatRide", "hatChime", "hatTick", null] },
  // row 3: perc + bass mix
  { mode: "oneshot", quantize: "off", seeds: ["tomLow", "tomMid", "tomHigh", "cowbell", "bassSubC2", "bassSaw", "bassGlide", "bassSquare"] },
  // row 4: melodic stabs (one-shot)
  { mode: "oneshot", quantize: "off", seeds: ["melMinor", "melMajor", "melPluck", "melArpUp", "melBell", "melOrgan", "melPad", null] },
  // row 5: vox + fx one-shots
  { mode: "oneshot", quantize: "off", seeds: ["voxAh", "voxOh", "voxEh", "voxOo", "fxSweepUp", "fxDown", "fxZap", "fxLaser"] },
  // row 6: loop pads, bar-quantized on the shared grid
  { mode: "loop", quantize: "bar", seeds: ["loop4x4", "loopBreak", "loopHalf", "loopHouse", "loopIndus", "loopHypno", null, null] },
  // row 7: empty pads for the user's own assignments
  { mode: "oneshot", quantize: "off", seeds: [null, null, null, null, null, null, null, null] },
];

export function defaultLayout(): LPLayout {
  const pads: LPPad[] = [];
  for (let row = 0; row < 8; row++) {
    const spec = ROWS[row] ?? { mode: "oneshot" as LPMode, quantize: "off" as LPQuantize, seeds: [] };
    for (let col = 0; col < 8; col++) {
      const index = row * 8 + col;
      const sampleId = spec.seeds[col] ?? null;
      const sample = sampleId ? getSample(sampleId) : undefined;
      const color = sample ? sample.color : categoryColor("kicks");
      pads.push(makePad(index, sampleId, sample?.name ?? "", spec.mode, spec.quantize, color));
    }
  }
  return {
    version: 1,
    bpm: 138,
    pads,
    masterFx: { filter: 1, reverb: 0.25, delay: 0.18, drive: 0.08, stutter: false, gate: false, pan: 0 },
  };
}

// ---------- tolerant deserialization ----------

function num(v: unknown, def: number, lo: number, hi: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : def;
  return Math.min(hi, Math.max(lo, n));
}

function quantizeOf(v: unknown): LPQuantize {
  return v === "bar" || v === "half" || v === "beat" || v === "off" ? v : "off";
}

function modeOf(v: unknown): LPMode {
  return v === "loop" || v === "hold" || v === "oneshot" ? v : "oneshot";
}

function padFrom(raw: unknown, index: number): LPPad {
  const empty = makePad(index, null, "", "oneshot", "off", categoryColor("kicks"));
  if (typeof raw !== "object" || raw === null) return empty;
  const r = raw as Record<string, unknown>;
  // user samples may not be re-registered yet when loadLayout() runs (they
  // restore asynchronously at engine init) — keep their ids anyway
  const sampleId =
    typeof r.sampleId === "string" && (r.sampleId.startsWith("user-") || getSample(r.sampleId))
      ? r.sampleId
      : null;
  const mode = modeOf(r.mode);
  const quantize = quantizeOf(r.quantize);
  const sample = sampleId ? getSample(sampleId) : undefined;
  // legacy palette colors (never user-customized) migrate to the vivid launchpad palette
  const rawColor = typeof r.color === "string" ? r.color.toLowerCase() : null;
  const color =
    rawColor && LEGACY_COLORS.has(rawColor)
      ? (sample?.color ?? categoryColor("kicks"))
      : (rawColor ?? sample?.color ?? categoryColor("kicks"));
  return {
    id: typeof r.id === "string" ? r.id : `p${index}`,
    index,
    label: typeof r.label === "string" ? r.label.slice(0, 10).toUpperCase() : (sample?.name ?? ""),
    sampleId,
    mode,
    quantize,
    gain: num(r.gain, 0.9, 0, 1.5),
    pitch: num(r.pitch, 0, -12, 12),
    reverse: r.reverse === true,
    cutoff: num(r.cutoff, 1, 0, 1),
    filterType: r.filterType === "hp" ? "hp" : "lp", // old layouts migrate to "lp"
    pan: num(r.pan, 0, -1, 1),
    decay: num(r.decay, 0, 0, 60),
    reverb: num(r.reverb, 0.08, 0, 1),
    delay: num(r.delay, 0.05, 0, 1),
    color,
  };
}

function fxFrom(raw: unknown): LPMasterFx {
  const def: LPMasterFx = { filter: 1, reverb: 0.25, delay: 0.18, drive: 0.06, stutter: false, gate: false, pan: 0 };
  if (typeof raw !== "object" || raw === null) return def;
  const r = raw as Record<string, unknown>;
  return {
    filter: num(r.filter, def.filter, 0, 1),
    reverb: num(r.reverb, def.reverb, 0, 1),
    delay: num(r.delay, def.delay, 0, 1),
    drive: num(r.drive, def.drive, 0, 1),
    stutter: r.stutter === true,
    gate: r.gate === true,
    pan: num(r.pan, def.pan, -1, 1),
  };
}

/** null when the layout is beyond repair → caller uses defaultLayout() */
function sanitizeLayout(raw: unknown): LPLayout | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return null;
  const bpm = num(r.bpm, 124, 40, 240);
  if (!Array.isArray(r.pads) || r.pads.length !== PAD_COUNT) return null;
  const pads = r.pads.map((p, i) => padFrom(p, i));
  return { version: 1, bpm, pads, masterFx: fxFrom(r.masterFx) };
}

export function loadLayout(): LPLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultLayout();
    return sanitizeLayout(JSON.parse(raw)) ?? defaultLayout();
  } catch {
    return defaultLayout(); // corrupt JSON / blocked storage
  }
}

export function saveLayout(layout: LPLayout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // quota / private mode — saving is best-effort
  }
}
