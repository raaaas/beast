import { describe, expect, it } from "vitest";
import { formatAdded, formatAddedOne, GRID_COLS, GRID_ROWS, placePads } from "../src/lib/placement";
import type { Pad } from "../src/state/types";

function pad(id: string, col: number, row: number, patch: Partial<Pad> = {}): Pad {
  return {
    id,
    col,
    row,
    label: id.toUpperCase().slice(0, 10),
    group: "drums",
    kind: "sample",
    code: `s("${id}")`,
    mode: "oneshot",
    quantize: "now",
    locked: false,
    aiTouched: false,
    source: "code",
    ...patch,
  };
}

function fullGrid(): Pad[] {
  const pads: Pad[] = [];
  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < GRID_ROWS; row++) pads.push(pad(`p${col}-${row}`, col, row));
  }
  return pads;
}

describe("pad placement", () => {
  it("fills empty slots first in column-major order and keeps locked pads", () => {
    const existing = [pad("kick", 0, 0, { locked: true }), pad("hat", 0, 1)];
    const incoming = [pad("a", 3, 4), pad("b", 3, 5), pad("c", 7, 5)];
    const result = placePads(existing, incoming);
    expect(result.placed.map((item) => [item.col, item.row])).toEqual([
      [0, 2],
      [0, 3],
      [0, 4],
    ]);
    expect(result.placed.every((item) => item.replaced === null)).toBe(true);
    expect(result.pads.find((item) => item.id === "kick")?.locked).toBe(true);
  });

  it("replaces the oldest non-locked, non-playing pad only when the grid is full", () => {
    const existing = fullGrid();
    existing[0] = { ...existing[0]!, locked: true };
    existing[1] = { ...existing[1]!, locked: true };
    const incoming = [pad("new-1", 0, 0), pad("new-2", 0, 0)];
    // p0-0 is locked, p0-1 is locked, so p1-0 is the first replaceable slot.
    const result = placePads(existing, incoming, ["p1-0"]);
    expect(result.placed.map((item) => [item.col, item.row])).toEqual([
      [1, 1],
      [1, 2],
    ]);
    expect(result.placed[0]?.replaced?.id).toBe("p1-1");
    expect(result.placed[1]?.replaced?.id).toBe("p1-2");
    expect(result.pads.find((item) => item.id === "p0-0")?.locked).toBe(true);
    expect(result.pads.find((item) => item.id === "p1-0")).toBeTruthy();
  });

  it("skips incoming pads when every slot is locked or playing", () => {
    const existing = fullGrid().map((item) => ({ ...item, locked: true }));
    const result = placePads(existing, [pad("new", 0, 0)]);
    expect(result.placed).toHaveLength(0);
    expect(result.skipped).toBe(1);
    expect(result.pads).toHaveLength(GRID_COLS * GRID_ROWS);
  });

  it("keeps ids unique when the same sample is placed twice", () => {
    const result = placePads([], [pad("lib:pack:hat", 0, 0), pad("lib:pack:hat", 0, 0)]);
    expect(result.placed[0]?.pad.id).toBe("lib:pack:hat");
    expect(result.placed[1]?.pad.id).toBe("lib:pack:hat~2");
  });

  it("formats the flash list with five names and a remainder", () => {
    const placed = [0, 1, 2, 3, 4, 5].map((index) => ({
      pad: pad(`KICK ${index}`, 0, index, { group: "drums" }),
      col: 0,
      row: index,
      replaced: null,
    }));
    expect(formatAdded(placed)).toBe(
      "ADDED: KICK 0 @ DRUMS R0, KICK 1 @ DRUMS R1, KICK 2 @ DRUMS R2, KICK 3 @ DRUMS R3, KICK 4 @ DRUMS R4, +1 more",
    );
    expect(formatAdded([])).toContain("NO FREE SLOTS");
    expect(formatAddedOne(placed[2], "kick_02")).toBe("ADDED KICK_02 AT DRUMS ROW 2");
  });
});
