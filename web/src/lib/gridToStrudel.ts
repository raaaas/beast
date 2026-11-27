import type { GridBar, GridDoc, GridLane } from "./grid";

export interface GridPadCode {
  kind: "drums" | "bass" | "melody";
  code: string;
}

const DRUM_SOUND: Record<"K" | "S" | "H" | "P", string> = {
  K: 's("sbd").decay(0.3)',
  S: 's("white").hpf(1500).decay(0.12).gain(0.6)',
  H: 's("white").hpf(7000).decay(0.03).gain(0.35)',
  P: 's("pink").hpf(2500).decay(0.08).gain(0.35)',
};

function effectiveLanes(doc: GridDoc): GridBar[] {
  const byBar = new Map<number, GridBar>();
  return doc.bars.map((bar) => {
    let resolved = bar;
    if (bar.repeatOf !== undefined) {
      const source = byBar.get(bar.repeatOf);
      resolved = source ? { bar: bar.bar, lanes: source.lanes } : bar;
    }
    byBar.set(bar.bar, resolved);
    return resolved;
  });
}

function forbidSilence(parts: string[]): string {
  return parts.length === 1 ? parts[0]! : `slowcat(${parts.join(", ")})`;
}

function drumCode(bars: GridBar[]): string | null {
  const lanes = ["K", "S", "H", "P"] as const;
  const patterns: string[] = [];
  for (const lane of lanes) {
    if (!bars.some((bar) => bar.lanes?.[lane])) continue;
    const parts = bars.map((bar) => {
      const cells = bar.lanes?.[lane];
      if (!cells) return "silence";
      const mask = [...cells].map((cell) => (cell === "x" ? "x" : "~")).join(" ");
      return `${DRUM_SOUND[lane]}.struct("${mask}")`;
    });
    patterns.push(forbidSilence(parts));
  }
  return patterns.length ? `stack(${patterns.join(", ")})` : null;
}

function noteToken(cells: string): string {
  const tokens: string[] = [];
  let index = 0;
  while (index < cells.length) {
    const char = cells[index]!;
    if (char === ".") {
      tokens.push("~");
      index++;
    } else if (char === "-") {
      index++;
    } else {
      const match = /^[a-g](?:#|b)?[0-9]/.exec(cells.slice(index));
      if (!match) {
        index++;
        continue;
      }
      let held = 0;
      let cursor = index + match[0].length;
      while (cells[cursor] === "-") {
        held++;
        cursor++;
      }
      tokens.push(held ? `${match[0]}@${held + 1}` : match[0]);
      index = cursor;
    }
  }
  return tokens.join(" ");
}

function melodyCode(bars: GridBar[], lane: GridLane, patch: string): string | null {
  if (!bars.some((bar) => bar.lanes?.[lane])) return null;
  const parts = bars.map((bar) => {
    const cells = bar.lanes?.[lane];
    if (!cells || !/[a-g]/.test(cells)) return "silence";
    return `note("${noteToken(cells)}")${patch}`;
  });
  const hasNotes = bars.some((bar) => {
    const cells = bar.lanes?.[lane] ?? "";
    return /[a-g]/.test(cells);
  });
  return hasNotes ? forbidSilence(parts) : null;
}

export function gridToPadCodes(doc: GridDoc): GridPadCode[] {
  const bars = effectiveLanes(doc);
  const result: GridPadCode[] = [];
  const drums = drumCode(bars);
  if (drums) result.push({ kind: "drums", code: drums });
  const bass = melodyCode(bars, "B", '.s("sawtooth").lpf(700).decay(0.18)');
  if (bass) result.push({ kind: "bass", code: bass });
  const melody = melodyCode(bars, "M", '.s("triangle").lpf(2200).room(0.2).decay(0.15)');
  if (melody) result.push({ kind: "melody", code: melody });
  return result;
}
