// LAUNCHPAD library — the flat sample list the UI browses. Synth samples are
// registered up front (durations fill in after the bank renders); pack
// imports land here too via registerPackSample().

import type { LPCategory, LPSampleDef } from "./types";
import { SYNTH_SPECS } from "./synth";

/** Category → default pad color (kept in one place; store.ts derives pad colors from it). */
export function categoryColor(category: LPCategory): string {
  switch (category) {
    case "kicks":
      return "#ff2d78";
    case "snares":
      return "#ff5c9e";
    case "hats":
      return "#ff70b0";
    case "perc":
      return "#ff3d6e";
    case "bass":
      return "#8b5cf6";
    case "melodic":
      return "#22d3ee";
    case "fx":
      return "#fb923c";
    case "vox":
      return "#e2e8f0";
    case "loops":
      return "#ef4444";
    case "user":
      return "#facc15";
  }
}

export const CATEGORIES: { id: LPCategory; label: string }[] = [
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

/** Categories to show right now: "MY SOUNDS" appears only once user samples exist. */
export function getCategories(): { id: LPCategory; label: string }[] {
  return userDefs.length > 0 ? [...CATEGORIES, { id: "user" as const, label: "MY SOUNDS" }] : [...CATEGORIES];
}

// defs exist before the bank renders; duration is patched in by the engine
const defs: LPSampleDef[] = SYNTH_SPECS.map((spec) => ({
  id: spec.id,
  name: spec.name,
  category: spec.category,
  duration: 0,
  color: spec.color,
  source: "synth",
  synthId: spec.id,
}));

/** user-imported samples (engine.registerUserSample); ids are `user-*` */
const userDefs: LPSampleDef[] = [];
let userSeq = 0;

/** sample.id → rendered buffer (synth bank + pack imports + user imports) */
const buffers = new Map<string, AudioBuffer>();

export function getLibrary(): LPSampleDef[] {
  return [...defs, ...userDefs];
}

export function getSample(id: string): LPSampleDef | undefined {
  return defs.find((def) => def.id === id) ?? userDefs.find((def) => def.id === id);
}

/** unique id for a new user sample (store pads may reference it before it is re-registered on reload) */
export function nextUserSampleId(): string {
  userSeq += 1;
  return `user-${Date.now().toString(36)}-${userSeq}`;
}

/** Register (or replace) a user-imported sample. */
export function registerUserSampleDef(def: LPSampleDef, buffer: AudioBuffer): void {
  removeUserSampleDef(def.id);
  userDefs.push(def);
  buffers.set(def.id, buffer);
}

/** Drop a user sample's def and buffer. */
export function removeUserSampleDef(id: string): void {
  const i = userDefs.findIndex((d) => d.id === id);
  if (i >= 0) userDefs.splice(i, 1);
  buffers.delete(id);
}

/** The user-imported samples currently registered. */
export function getUserSampleDefs(): LPSampleDef[] {
  return [...userDefs];
}

/** Register a pack-imported sample (or replace an existing id). */
export function registerPackSample(def: LPSampleDef, buffer: AudioBuffer): void {
  const existing = defs.findIndex((d) => d.id === def.id);
  if (existing >= 0) defs.splice(existing, 1);
  defs.push(def);
  buffers.set(def.id, buffer);
}

/** engine-only: attach rendered synth buffers and fill in durations */
export function registerSynthBuffers(bank: Map<string, AudioBuffer>): void {
  for (const [id, buf] of bank) {
    buffers.set(id, buf);
    const def = defs.find((d) => d.id === id);
    if (def) def.duration = buf.duration;
  }
}

export function resolveBuffer(sample: LPSampleDef): AudioBuffer | null {
  return buffers.get(sample.id) ?? null;
}
