import type { Pad } from "../state/types";

export const GRID_COLS = 8;
export const GRID_ROWS = 6;
export const GRID_SLOTS = GRID_COLS * GRID_ROWS;

export interface PadPlacement {
  pad: Pad;
  col: number;
  row: number;
  /** Pad that was displaced, or null when the slot was empty. */
  replaced: Pad | null;
}

export interface PlacementResult {
  pads: Pad[];
  placed: PadPlacement[];
  /** Incoming pads that could not be placed (no empty or replaceable slot). */
  skipped: number;
}

function slotKey(col: number, row: number): string {
  return `${col}:${row}`;
}

function uniqueId(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}~${suffix}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}

/**
 * Place incoming pads into empty slots first (column-major: col 0..7, row
 * 0..5). Only when the grid is full may a pad replace the oldest pad that is
 * neither locked nor playing. Locked slots are never touched.
 */
export function placePads(
  existing: readonly Pad[],
  incoming: readonly Pad[],
  playingIds: readonly string[] = [],
): PlacementResult {
  const playing = new Set(playingIds);
  const used = new Set(existing.map((pad) => pad.id));
  const occupied = new Set(existing.map((pad) => slotKey(pad.col, pad.row)));
  const replacedIds = new Set<string>();
  const placed: PadPlacement[] = [];
  let skipped = 0;

  for (const pad of incoming) {
    let col = -1;
    let row = -1;
    let replaced: Pad | null = null;

    scan: for (let candidateCol = 0; candidateCol < GRID_COLS; candidateCol++) {
      for (let candidateRow = 0; candidateRow < GRID_ROWS; candidateRow++) {
        if (!occupied.has(slotKey(candidateCol, candidateRow))) {
          col = candidateCol;
          row = candidateRow;
          break scan;
        }
      }
    }

    if (col === -1) {
      const victim = existing.find(
        (candidate) =>
          !candidate.locked && !playing.has(candidate.id) && !replacedIds.has(candidate.id),
      );
      if (!victim) {
        skipped++;
        continue;
      }
      col = victim.col;
      row = victim.row;
      replaced = victim;
      replacedIds.add(victim.id);
    }

    const id = uniqueId(pad.id, used);
    const nextPad: Pad = { ...pad, id, col, row };
    occupied.add(slotKey(col, row));
    placed.push({ pad: nextPad, col, row, replaced });
  }

  const kept = existing.filter((pad) => !replacedIds.has(pad.id));
  return { pads: [...kept, ...placed.map((item) => item.pad)], placed, skipped };
}

/** "ADDED: KICK 4X4 @ DRUMS R0, ..." truncated after five names. */
export function formatAdded(placed: readonly PadPlacement[], limit = 5): string {
  if (placed.length === 0) return "NO FREE SLOTS — STOP OR UNLOCK A PAD";
  const names = placed.map(
    (item) => `${item.pad.label} @ ${item.pad.group.toUpperCase()} R${item.row}`,
  );
  const shown = names.slice(0, limit);
  const rest = names.length - shown.length;
  return `ADDED: ${shown.join(", ")}${rest > 0 ? `, +${rest} more` : ""}`;
}

/** "ADDED KICK_01 AT DRUMS ROW 2" for the one-shot → PAD action. */
export function formatAddedOne(placed: PadPlacement | undefined, fallback: string): string {
  if (!placed) return "NO FREE SLOTS — STOP OR UNLOCK A PAD";
  return `ADDED ${fallback.toUpperCase()} AT ${placed.pad.group.toUpperCase()} ROW ${placed.row}`;
}
