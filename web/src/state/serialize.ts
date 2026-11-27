import type { Group, PadMode, Project, Quantize } from "./types";

const GROUPS: readonly Group[] = ["drums", "bass", "synth", "sample", "fx", "ai"];
const PAD_MODES: readonly PadMode[] = ["loop", "oneshot", "toggle", "hold"];
const QUANTIZES: readonly Quantize[] = ["cycle", "half", "beat", "now"];
const PAD_KINDS = ["code", "sample", "stem"] as const;
const SOURCES = ["visual", "code"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(path: string, expected: string): never {
  throw new Error(`Invalid project: ${path} must be ${expected}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  return isRecord(value) ? value : fail(path, "an object");
}

function array(value: unknown, path: string): unknown[] {
  return Array.isArray(value) ? value : fail(path, "an array");
}

function str(value: unknown, path: string): string {
  return typeof value === "string" ? value : fail(path, "a string");
}

function num(value: unknown, path: string): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fail(path, "a finite number");
}

function bool(value: unknown, path: string): boolean {
  return typeof value === "boolean" ? value : fail(path, "a boolean");
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    fail(path, `one of ${allowed.join(", ")}`);
  }
  return value as T;
}

function integerInRange(value: unknown, min: number, max: number, path: string): number {
  const n = num(value, path);
  if (!Number.isInteger(n) || n < min || n > max) fail(path, `an integer ${min}..${max}`);
  return n;
}

function optionalStr(value: unknown, path: string): void {
  if (value !== undefined) str(value, path);
}

function assertPad(value: unknown, index: number): void {
  const path = `pads[${index}]`;
  const pad = record(value, path);
  str(pad.id, `${path}.id`);
  integerInRange(pad.col, 0, 7, `${path}.col`);
  integerInRange(pad.row, 0, 5, `${path}.row`);
  str(pad.label, `${path}.label`);
  oneOf(pad.group, GROUPS, `${path}.group`);
  oneOf(pad.kind, PAD_KINDS, `${path}.kind`);
  str(pad.code, `${path}.code`);
  oneOf(pad.mode, PAD_MODES, `${path}.mode`);
  oneOf(pad.quantize, QUANTIZES, `${path}.quantize`);
  bool(pad.locked, `${path}.locked`);
  bool(pad.aiTouched, `${path}.aiTouched`);
  oneOf(pad.source, SOURCES, `${path}.source`);
  optionalStr(pad.sampleRef, `${path}.sampleRef`);
  optionalStr(pad.visualHash, `${path}.visualHash`);
  if (pad.visual !== undefined) record(pad.visual, `${path}.visual`);
}

function assertProject(value: unknown): Project {
  const project = record(value, "project");
  if (project.version !== 1) fail("version", "1");

  array(project.pads, "pads").forEach(assertPad);

  array(project.scenes, "scenes").forEach((value, index) => {
    const path = `scenes[${index}]`;
    const scene = record(value, path);
    str(scene.id, `${path}.id`);
    str(scene.name, `${path}.name`);
    integerInRange(scene.row, 0, 5, `${path}.row`);
  });

  array(project.channels, "channels").forEach((value, index) => {
    const path = `channels[${index}]`;
    const channel = record(value, path);
    integerInRange(channel.col, 0, 7, `${path}.col`);
    num(channel.gain, `${path}.gain`);
    num(channel.pan, `${path}.pan`);
    num(channel.lpf, `${path}.lpf`);
    bool(channel.muted, `${path}.muted`);
    bool(channel.solo, `${path}.solo`);
    bool(channel.aiAllowed, `${path}.aiAllowed`);
  });

  const master = record(project.master, "master");
  num(master.bpm, "master.bpm");
  num(master.volume, "master.volume");
  num(master.filter, "master.filter");
  num(master.reverb, "master.reverb");

  str(project.masterCode, "masterCode");
  if (project.safeLoopPadId !== null) str(project.safeLoopPadId, "safeLoopPadId");
  if (project.reduceMotion === undefined) project.reduceMotion = false;
  else bool(project.reduceMotion, "reduceMotion");

  // The object was validated field by field; keep unknown optional fields (the
  // M2b visual model) intact for round-tripping.
  return value as unknown as Project;
}

export function serializeProject(project: Project): string {
  return JSON.stringify(project);
}

export function deserializeProject(input: string | unknown): Project {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid project JSON: ${message}`);
    }
  }
  return assertProject(value);
}
