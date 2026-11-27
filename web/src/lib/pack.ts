import type { Pad } from "../state/types";
import { unzip } from "./zip";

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

export interface PackFile {
  path: string;
  type: string;
  data: ArrayBuffer;
}

export interface StoredPack {
  id: string;
  manifest: PackManifest;
  grid: string;
  pads: Pad[];
  files: PackFile[];
  importedAt: number;
}

function mimeFor(path: string): string {
  if (path.endsWith(".wav")) return "audio/wav";
  if (path.endsWith(".m4a") || path.endsWith(".aac")) return "audio/mp4";
  return "application/octet-stream";
}

function decodePath(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

/** Parse a .beastpack.zip into a storage-ready record. No network, no dependency. */
export async function readPackZip(bytes: Uint8Array): Promise<StoredPack> {
  const entries = await unzip(bytes);
  const packBytes = entries.get("pack.json");
  if (!packBytes) throw new Error("pack.json is missing");
  const manifest = JSON.parse(new TextDecoder().decode(packBytes)) as PackManifest;
  if (manifest.format !== 1) throw new Error(`unsupported pack format ${manifest.format}`);
  if (!Array.isArray(manifest.loops) || manifest.loops.length === 0) {
    throw new Error("pack has no loops");
  }
  const padsBytes = entries.get("pads.json");
  const pads = padsBytes ? (JSON.parse(new TextDecoder().decode(padsBytes)) as Pad[]) : [];
  const grid = entries.get("grid.txt")
    ? new TextDecoder().decode(entries.get("grid.txt")!)
    : "";

  const files: PackFile[] = [];
  for (const [path, data] of entries) {
    if (!path.startsWith("loops/") && !path.startsWith("stems/")) continue;
    const copy = data.slice();
    files.push({ path, type: mimeFor(path), data: copy.buffer as ArrayBuffer });
  }
  if (files.length === 0) throw new Error("pack has no audio files");
  return { id: manifest.id || manifest.slug, manifest, grid, pads, files, importedAt: Date.now() };
}

/** Build the Strudel sample map for loops, e.g. name -> [object URL]. */
export function buildPackSamples(pack: StoredPack): {
  map: Record<string, string[]>;
  urls: string[];
} {
  const map: Record<string, string[]> = {};
  const urls: string[] = [];
  for (const file of pack.files) {
    if (!file.path.startsWith("loops/")) continue;
    const url = URL.createObjectURL(new Blob([file.data], { type: file.type }));
    urls.push(url);
    map[decodePath(file.path)] = [url];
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
