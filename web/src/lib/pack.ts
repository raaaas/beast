import type { Group, Pad } from "../state/types";
import { readZipIndex, unzipEntry, type ZipEntryInfo } from "./zip";

export interface PackLoop {
  file: string;
  stem: string;
  section: string;
  bars: number;
}

export interface PackManifest {
  format: number;
  id: string;
  slug: string;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  bars: number;
  duration_s: number;
  sections: { label: string; start_bar: number; end_bar: number; energy: number }[];
  stems: string[];
  loops: PackLoop[];
  warnings?: string[];
}

/** Index row only; the audio bytes stay compressed inside `StoredPack.zip`. */
export interface PackFile extends ZipEntryInfo {
  type: string;
}

export interface StoredPack {
  id: string;
  manifest: PackManifest;
  grid: string;
  pads: Pad[];
  /** Raw .beastpack.zip bytes. Stored as a Blob so slicing never copies. */
  zip: Blob;
  /** Audio entries, extractable on demand with unzipEntry(pack.zip, file). */
  files: PackFile[];
  importedAt: number;
}

export interface PackSample {
  name: string;
  file: string;
  stem: string;
  section: string;
  bars: number;
}

function mimeFor(path: string): string {
  if (path.endsWith(".wav")) return "audio/wav";
  if (path.endsWith(".m4a") || path.endsWith(".aac")) return "audio/mp4";
  return "application/octet-stream";
}

/** Loop file basename without extension: "loops/hat_01.wav" -> "hat_01". */
export function sampleName(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

async function readText(zip: Blob, entries: ZipEntryInfo[], path: string): Promise<string | undefined> {
  const entry = entries.find((item) => item.path === path);
  if (!entry) return undefined;
  return new TextDecoder().decode(await unzipEntry(zip, entry));
}

/**
 * Parse a .beastpack.zip into a storage-ready record. Only pack.json/pads.json/
 * grid.txt are inflated; wav entries are indexed and left compressed.
 */
export async function readPackZip(bytes: Uint8Array): Promise<StoredPack> {
  const entries = readZipIndex(bytes);
  const zip = new Blob([bytes.slice().buffer]);
  const manifestText = await readText(zip, entries, "pack.json");
  if (!manifestText) throw new Error("pack.json is missing");
  const manifest = JSON.parse(manifestText) as PackManifest;
  if (manifest.format !== 1) throw new Error(`unsupported pack format ${manifest.format}`);
  if (!Array.isArray(manifest.loops) || manifest.loops.length === 0) {
    throw new Error("pack has no loops");
  }
  const padsText = await readText(zip, entries, "pads.json");
  const pads = padsText ? (JSON.parse(padsText) as Pad[]) : [];
  const grid = (await readText(zip, entries, "grid.txt")) ?? "";

  const files: PackFile[] = [];
  for (const entry of entries) {
    if (!entry.path.startsWith("loops/") && !entry.path.startsWith("stems/")) continue;
    files.push({ ...entry, type: mimeFor(entry.path) });
  }
  if (files.length === 0) throw new Error("pack has no audio files");
  return { id: manifest.id || manifest.slug, manifest, grid, pads, zip, files, importedAt: Date.now() };
}

/** Every loop in manifest order, with its display tag and sample name. */
export function packSamples(pack: StoredPack): PackSample[] {
  return pack.manifest.loops.map((loop) => ({
    name: sampleName(loop.file),
    file: loop.file,
    stem: loop.stem,
    section: loop.section,
    bars: loop.bars,
  }));
}

function fileForSample(pack: StoredPack, name: string): PackFile {
  const file = pack.files.find((item) => sampleName(item.path) === name);
  if (!file) throw new Error(`sample ${name} is not in this pack`);
  return file;
}

/** Decode one loop on demand (Blob slice -> optional inflate). */
export async function readPackSample(
  pack: StoredPack,
  name: string,
): Promise<{ data: Uint8Array; type: string }> {
  const file = fileForSample(pack, name);
  return { data: await unzipEntry(pack.zip, file), type: file.type };
}

/**
 * Build the Strudel sample map for the requested loops only. Each URL is
 * created from freshly extracted bytes, never from every wav in the pack.
 */
export async function buildPackSamples(
  pack: StoredPack,
  names: readonly string[],
): Promise<{ map: Record<string, string[]>; urls: string[] }> {
  const map: Record<string, string[]> = {};
  const urls: string[] = [];
  for (const name of names) {
    const { data, type } = await readPackSample(pack, name);
    const url = URL.createObjectURL(new Blob([data.slice().buffer], { type }));
    urls.push(url);
    map[name] = [url];
  }
  return { map, urls };
}

/** Copy pads.json into the project, namespacing ids per pack. */
export function padsForPack(pack: StoredPack): Pad[] {
  return pack.pads.map((pad) => ({
    ...pad,
    id: `${pack.manifest.slug}:${pad.id}`,
    label: pad.label.slice(0, 10),
    source: "code",
    kind: "sample",
    sampleRef: pad.sampleRef ?? pad.id,
  }));
}

const DRUM = /drum|kick|snare|hat|perc|tom|clave|conga|shaker|ride|crash|cymbal|rim|clap|whistle|bongo|wood|guiro|cowbell|cabasa|agogo|timbale|tambourine/i;

/** Map a loop's instrument/section tag onto a Play grid group. */
export function groupForLoop(loop: Pick<PackLoop, "stem" | "section">): Group {
  const tag = `${loop.section} ${loop.stem}`;
  if (/bass/i.test(tag)) return "bass";
  if (/synth|pad|lead|chord|arp|key|stab/i.test(tag)) return "synth";
  if (/fx|riser|sweep|noise/i.test(tag)) return "fx";
  if (DRUM.test(tag)) return "drums";
  if (loop.stem === "bass") return "bass";
  if (loop.stem === "synth") return "synth";
  if (loop.stem === "fx") return "fx";
  return "sample";
}

/** Single-library-sample pad; placement assigns the final col/row. */
export function padForSample(pack: StoredPack, sample: PackSample): Pad {
  return {
    id: `lib:${pack.id}:${sample.name}`,
    col: 0,
    row: 0,
    label: sample.name.slice(0, 10).toUpperCase(),
    group: groupForLoop(sample),
    kind: "sample",
    code: `s("${sample.name}")`,
    mode: "oneshot",
    quantize: "now",
    locked: false,
    aiTouched: false,
    sampleRef: sample.name,
    source: "code",
  };
}

/** Release object URLs when a pack is removed or its samples are replaced. */
export function releasePackSamples(urls: readonly string[]): void {
  for (const url of urls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Already revoked or unsupported in this environment.
    }
  }
}

export function packNotice(pack: StoredPack): string {
  const warnings = pack.manifest.warnings ?? [];
  if (warnings.length) return warnings.join(" • ");
  return `${pack.manifest.stems.join(", ")} • ${pack.manifest.loops.length} loops`;
}
