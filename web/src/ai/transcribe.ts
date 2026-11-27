import type { Pad, Project } from "../state/types";
import { parseGrid } from "../lib/grid";
import { gridToPadCodes } from "../lib/gridToStrudel";
import { eligiblePads } from "./eligibility";

export interface TranscriptionEntry {
  pad: Pad;
  code: string;
}

export interface TranscriptionPlan {
  entries: TranscriptionEntry[];
  error: string | null;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Convert BEAST-GRID text into validated code targets on eligible pads. */
export async function planTranscription(
  project: Project,
  gridText: string,
  validate: (code: string) => Promise<{ ok: boolean; error?: string }>,
): Promise<TranscriptionPlan> {
  let doc;
  try {
    doc = parseGrid(gridText);
  } catch (error) {
    return { entries: [], error: `GRID ERROR: ${message(error)}` };
  }
  const codes = gridToPadCodes(doc);
  if (codes.length === 0) return { entries: [], error: "GRID HAS NO PLAYABLE LANES" };

  const eligible = eligiblePads(project);
  const used = new Set<string>();
  const entries: TranscriptionEntry[] = [];
  let error: string | null = null;

  for (const entry of codes) {
    const pad = eligible.find((candidate) => {
      if (used.has(candidate.id)) return false;
      if (entry.kind === "drums") return candidate.group === "drums";
      if (entry.kind === "bass") return candidate.group === "bass";
      return candidate.group === "synth" || candidate.group === "ai";
    });
    if (!pad) continue;
    used.add(pad.id);
    const valid = await validate(entry.code);
    if (!valid.ok) {
      error = `GRID CODE INVALID: ${valid.error ?? "unknown"}`;
      continue;
    }
    entries.push({ pad, code: entry.code });
  }
  if (entries.length === 0) error = error ?? "NO ELIGIBLE PADS FOR GRID LANES";
  return { entries, error };
}
