/**
 * BEAST-GRID v1 parser/printer (MCP.md section 5).
 *
 * Cells are tokens; drum lanes use one char per step (x/.), note lanes use
 * `.` rest, `-` hold, or a note like a1/c#2/bb3 as ONE step. Trailing rests may
 * be omitted in text and are padded on parse; printing always emits full bars.
 */

export type GridLane = "K" | "S" | "H" | "P" | "B" | "M";
const LANE_ORDER: readonly GridLane[] = ["K", "S", "H", "P", "B", "M"];
const NOTE_LANES: readonly GridLane[] = ["B", "M"];

export interface GridBar {
  bar: number;
  repeatOf?: number;
  lanes?: Partial<Record<GridLane, string>>;
}

export interface GridDoc {
  version: 1;
  bpm: number;
  key: string;
  steps: number;
  bars: GridBar[];
}

function fail(line: number, message: string): never {
  throw new Error(`BEAST-GRID line ${line}: ${message}`);
}

function padCells(cells: string, steps: number, line: number): string {
  if (cells.length > steps) fail(line, `too many steps (${cells.length} > ${steps})`);
  return cells + ".".repeat(steps - cells.length);
}

function parseDrumLane(value: string, steps: number, line: number): string {
  if (/[^x.]/.test(value)) fail(line, `drum lane may only contain x and . (${value})`);
  return padCells(value, steps, line);
}

function parseNoteLane(value: string, steps: number, line: number): string {
  const cells: string[] = [];
  let index = 0;
  let holding = false;
  while (index < value.length) {
    const char = value[index]!;
    if (char === " ") {
      index++;
      continue;
    }
    if (char === ".") {
      cells.push(".");
      holding = false;
      index++;
    } else if (char === "-") {
      if (!holding) fail(line, "hold '-' without a preceding note");
      cells.push("-");
      index++;
    } else {
      const match = /^[a-g](?:#|b)?[0-9]/.exec(value.slice(index));
      if (!match) fail(line, `bad note token at "${value.slice(index)}"`);
      cells.push(match[0]);
      holding = true;
      index += match[0].length;
    }
    if (cells.length > steps) fail(line, `too many steps (> ${steps})`);
  }
  if (cells.length > steps) fail(line, `too many steps (${cells.length} > ${steps})`);
  return cells.join("") + ".".repeat(steps - cells.length);
}

export function parseGrid(text: string): GridDoc {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  let cursor = 0;
  while (lines[cursor] === "") cursor++;
  const header = lines[cursor];
  if (!header) fail(1, "missing header");
  const headerMatch = /^#BEAST-GRID v1 bpm=(\d+(?:\.\d+)?) key=(\S+) steps=(\d+)$/.exec(header);
  if (!headerMatch) fail(cursor + 1, "expected '#BEAST-GRID v1 bpm=... key=... steps=...'");
  const bpm = Number(headerMatch[1]);
  const key = headerMatch[2]!;
  const steps = Number(headerMatch[3]);
  if (!Number.isFinite(bpm) || bpm <= 0) fail(cursor + 1, "invalid bpm");
  if (!Number.isInteger(steps) || steps <= 0) fail(cursor + 1, "invalid steps");

  const bars: GridBar[] = [];
  let current: GridBar | null = null;
  const seenBarNumbers = new Set<number>();

  for (cursor++; cursor < lines.length; cursor++) {
    const line = lines[cursor];
    if (!line) continue;
    const barMatch = /^bar (\d+)(?: = bar (\d+))?$/.exec(line);
    if (barMatch) {
      const bar = Number(barMatch[1]);
      if (seenBarNumbers.has(bar)) fail(cursor + 1, `duplicate bar ${bar}`);
      const repeatOf = barMatch[2] ? Number(barMatch[2]) : undefined;
      if (repeatOf !== undefined) {
        if (repeatOf === bar || !seenBarNumbers.has(repeatOf)) {
          fail(cursor + 1, `repeat references unknown bar ${repeatOf}`);
        }
        current = { bar, repeatOf };
      } else {
        current = { bar, lanes: {} };
      }
      seenBarNumbers.add(bar);
      bars.push(current);
      continue;
    }

    const laneMatch = /^([KSHPMB]):\s*(.*)$/.exec(line);
    if (!laneMatch) fail(cursor + 1, `unexpected line "${line}"`);
    if (!current) fail(cursor + 1, "lane before first bar");
    if (current.repeatOf !== undefined) fail(cursor + 1, "repeated bar cannot have lanes");
    const lane = laneMatch[1] as GridLane;
    if (current.lanes?.[lane] !== undefined) fail(cursor + 1, `duplicate lane ${lane}`);
    const value = laneMatch[2]!;
    const cells = NOTE_LANES.includes(lane)
      ? parseNoteLane(value, steps, cursor + 1)
      : parseDrumLane(value, steps, cursor + 1);
    current.lanes![lane] = cells;
  }

  if (bars.length === 0) fail(lines.length, "no bars");
  return { version: 1, bpm, key, steps, bars };
}

export function printGrid(doc: GridDoc): string {
  const lines = [`#BEAST-GRID v1 bpm=${doc.bpm} key=${doc.key} steps=${doc.steps}`];
  for (const bar of doc.bars) {
    lines.push(`bar ${bar.bar}${bar.repeatOf !== undefined ? ` = bar ${bar.repeatOf}` : ""}`);
    if (!bar.lanes) continue;
    for (const lane of LANE_ORDER) {
      const cells = bar.lanes[lane];
      if (cells !== undefined) lines.push(`${lane}: ${cells}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
