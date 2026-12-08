export type WalzerFormat = "labels" | "module";

export interface BarRange {
  start: number;
  end: number;
}

export interface WalzerTrack {
  name: string;
  rawName: string;
  muted: boolean;
  expr: string;
  strudelExpr: string;
  ranges: BarRange[];
  minIntensity: number;
  duck: number;
  gain: number;
  color: string;
  line: number;
}

export interface WalzerDiagnostic {
  line: number;
  message: string;
  severity: "error" | "warning";
}

export interface ParsedWalzerSong {
  format: WalzerFormat;
  title: string;
  bpm: number;
  totalBars: number;
  tracks: WalzerTrack[];
  diagnostics: WalzerDiagnostic[];
}

export interface WalzerDocEntry {
  token: string;
  signature: string;
  summary: string;
  example: string;
  category: "walzer" | "source" | "filter" | "fx" | "time";
}

export const WALZER_DOCS: WalzerDocEntry[] = [
  {
    token: "setcpm",
    signature: "setcpm(bpm / 4)",
    summary: "Sets song tempo in cycles per minute. Divide BPM by 4 for 4/4 club bars.",
    example: "setcpm(138 / 4)",
    category: "walzer",
  },
  {
    token: "during",
    signature: '.during("1-8,13-16")',
    summary: "Schedules when a track plays across song bars (1-indexed ranges).",
    example: 'kick: s("bd*4").during("1-16")',
    category: "walzer",
  },
  {
    token: "intensity",
    signature: ".intensity(0.5)",
    summary: "Minimum performance intensity (0-1) required for this layer to enter.",
    example: 'hats: s("~ hh ~ hh").intensity(0.35)',
    category: "walzer",
  },
  {
    token: "duck",
    signature: ".duck(0.6)",
    summary: "Sidechain pumping amount against the kick pulse (0-1).",
    example: 'rumble: note("f1*16").s("sawtooth").duck(0.65)',
    category: "walzer",
  },
  {
    token: "song",
    signature: "export default song(meta, tracks)",
    summary: "Walzer Module export combining song metadata and named pattern layers.",
    example: 'export default song({ title: "Berlin", bpm: 138, bars: 16 }, { kick, bass })',
    category: "walzer",
  },
  {
    token: "s",
    signature: 's("bd*4")',
    summary: "Plays drum/sample mini-notation patterns (bd, sd, cp, hh, oh, cr, rim, perc).",
    example: 's("bd*4, ~ cp ~ cp")',
    category: "source",
  },
  {
    token: "note",
    signature: 'note("f1*16")',
    summary: "Plays melodic or bassline note names with a synth oscillator via .s().",
    example: 'note("f2 ~ f2 g#2").s("sawtooth")',
    category: "source",
  },
  {
    token: "lpf",
    signature: ".lpf(1200)",
    summary: "Low-pass filter cutoff frequency in Hz. Accepts LFO modulation like sine.range().",
    example: ".lpf(sine.range(300, 2600).slow(4))",
    category: "filter",
  },
  {
    token: "lpq",
    signature: ".lpq(12)",
    summary: "Low-pass filter resonance (Q). High values (8-18) create classic Acid 303 squelch.",
    example: ".lpf(900).lpq(14)",
    category: "filter",
  },
  {
    token: "hpf",
    signature: ".hpf(240)",
    summary: "High-pass filter cutoff in Hz to clean low end from hats, leads, and stabs.",
    example: ".hpf(320)",
    category: "filter",
  },
  {
    token: "gain",
    signature: ".gain(0.85)",
    summary: "Track output level (0 to 1.4). Linked directly to the timeline fader.",
    example: ".gain(0.85)",
    category: "fx",
  },
  {
    token: "room",
    signature: ".room(0.45)",
    summary: "Reverb wet send amount for dark warehouse space or psytrance depth.",
    example: ".room(0.55)",
    category: "fx",
  },
  {
    token: "delay",
    signature: ".delay(0.35)",
    summary: "Stereo dub echo send amount (pair with .delaytime(0.375) for dotted 8th).",
    example: ".delay(0.4).delaytime(0.375)",
    category: "fx",
  },
  {
    token: "distort",
    signature: ".distort(0.4)",
    summary: "Analog overdrive saturation for acid 303, industrial kicks, and dark psy leads.",
    example: ".distort(0.45)",
    category: "fx",
  },
  {
    token: "fast",
    signature: ".fast(2)",
    summary: "Speeds up pattern playback by a multiplier (e.g. 2 for 16th-note rolls).",
    example: ".fast(2)",
    category: "time",
  },
  {
    token: "slow",
    signature: ".slow(2)",
    summary: "Stretches pattern playback across multiple bars for evolving pads and sweeps.",
    example: ".slow(4)",
    category: "time",
  },
  {
    token: "jux",
    signature: ".jux(rev)",
    summary: "Applies a transformation in stereo right channel for wide hypnotic psy textures.",
    example: ".jux(rev)",
    category: "time",
  },
];

const TRACK_COLORS: Record<string, string> = {
  kick: "#b6ff3b",
  bd: "#b6ff3b",
  rumble: "#7be820",
  sub: "#7be820",
  bass: "#22d3ee",
  psybass: "#22d3ee",
  acid: "#f43f5e",
  acid303: "#f43f5e",
  hats: "#fbbf24",
  hh: "#fbbf24",
  clap: "#fb923c",
  perc: "#f97316",
  squelch: "#d946ef",
  fm: "#d946ef",
  lead: "#a855f7",
  arp: "#c084fc",
  stab: "#38bdf8",
  dub: "#38bdf8",
  pad: "#818cf8",
  drone: "#6366f1",
  fx: "#ec4899",
  riser: "#ec4899",
};

const FALLBACK_PALETTE = [
  "#b6ff3b",
  "#22d3ee",
  "#d946ef",
  "#fbbf24",
  "#f43f5e",
  "#38bdf8",
  "#fb923c",
  "#a855f7",
];

function colorForTrack(name: string, idx: number): string {
  const lower = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [key, color] of Object.entries(TRACK_COLORS)) {
    if (lower.includes(key)) return color;
  }
  return FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length] ?? "#b6ff3b";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function parseDuringSpec(spec: string, totalBars: number): BarRange[] {
  const ranges: BarRange[] = [];
  for (const part of spec.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) continue;
    const start = Math.max(1, Number(m[1]));
    const end = Math.max(start, m[2] ? Number(m[2]) : start);
    ranges.push({ start, end: Math.min(Math.max(totalBars, end), 128) });
  }
  return ranges.length > 0 ? ranges : [{ start: 1, end: totalBars }];
}

function checkDelimiters(expr: string, line: number): WalzerDiagnostic[] {
  const diags: WalzerDiagnostic[] = [];
  let parens = 0;
  let brackets = 0;
  let quote: string | null = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === "\\" && i + 1 < expr.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "(") {
      parens++;
    } else if (ch === ")") {
      parens--;
      if (parens < 0) {
        diags.push({ line, message: 'Unexpected closing ")"', severity: "error" });
        return diags;
      }
    } else if (ch === "[") {
      brackets++;
    } else if (ch === "]") {
      brackets--;
      if (brackets < 0) {
        diags.push({ line, message: 'Unexpected closing "]"', severity: "error" });
        return diags;
      }
    }
  }
  if (quote) {
    diags.push({ line, message: `Unterminated string literal (${quote})`, severity: "error" });
  }
  if (parens > 0) {
    diags.push({ line, message: `Unclosed "(" (${parens} missing)`, severity: "error" });
  }
  if (brackets > 0) {
    diags.push({ line, message: `Unclosed "[" (${brackets} missing)`, severity: "error" });
  }
  return diags;
}

function stripWalzerMethods(expr: string, duck: number): string {
  let clean = expr
    .replace(/\.during\s*\(\s*["'`][^"'`]*["'`]\s*\)/g, "")
    .replace(/\.intensity\s*\(\s*[\d.]+\s*\)/g, "")
    .replace(/\.duck\s*\(\s*[\d.]+\s*\)/g, "")
    .replace(/;\s*$/, "")
    .trim();

  // Translate Walzer .duck(amount) into subtle offbeat Strudel gain pumping
  if (duck > 0.05) {
    const dip = (1 - clamp(duck, 0, 0.85) * 0.72).toFixed(2);
    clean = `${clean}.gain("<${dip} 1 1 1>".fast(4))`;
  }
  return clean;
}

function parseTrackMetadata(
  rawName: string,
  expr: string,
  line: number,
  defaultBars: number,
  idx: number,
  diagnostics: WalzerDiagnostic[],
): WalzerTrack {
  const muted = rawName.startsWith("_");
  const name = muted ? rawName.slice(1) : rawName;

  diagnostics.push(...checkDelimiters(expr, line));

  const duringMatch = expr.match(/\.during\s*\(\s*["'`]([^"'`]*)["'`]\s*\)/);
  let ranges: BarRange[] = [{ start: 1, end: defaultBars }];
  if (duringMatch) {
    const rawSpec = duringMatch[1] ?? "";
    const parsed = parseDuringSpec(rawSpec, defaultBars);
    if (!/\d/.test(rawSpec)) {
      diagnostics.push({
        line,
        message: `Invalid .during("${rawSpec}") range; use format like "1-8" or "5-16".`,
        severity: "warning",
      });
    }
    ranges = parsed;
  }

  const intMatch = expr.match(/\.intensity\s*\(\s*([\d.]+)\s*\)/);
  const minIntensity = intMatch ? clamp(Number(intMatch[1]), 0, 1) : 0;

  const duckMatch = expr.match(/\.duck\s*\(\s*([\d.]+)\s*\)/);
  const duck = duckMatch ? clamp(Number(duckMatch[1]), 0, 1) : 0;

  const gainMatch = expr.match(/\.gain\s*\(\s*([\d.]+)\s*\)/);
  const gain = gainMatch ? clamp(Number(gainMatch[1]), 0, 1.5) : 0.85;

  return {
    name,
    rawName,
    muted,
    expr: expr.replace(/;\s*$/, "").trim(),
    strudelExpr: stripWalzerMethods(expr, duck),
    ranges,
    minIntensity,
    duck,
    gain,
    color: colorForTrack(name, idx),
    line,
  };
}

export function parseWalzerSong(code: string): ParsedWalzerSong {
  const lines = code.split(/\r?\n/);
  const isModule = /\bexport\s+default\s+song\b/.test(code) || /\bimport\s+\{/.test(code);
  const format: WalzerFormat = isModule ? "module" : "labels";

  let title = "Untitled Club Set";
  let bpm = 138;
  let totalBars = 16;
  const diagnostics: WalzerDiagnostic[] = [];
  const tracks: WalzerTrack[] = [];

  // Extract metadata from comments or song({...})
  const commentTitle = code.match(/\/\/\s*song:\s*([^\n·|]+)(?:[·|]\s*(\d+)\s*bars?)?/i);
  if (commentTitle) {
    title = (commentTitle[1] ?? title).trim();
    if (commentTitle[2]) {
      totalBars = clamp(Number(commentTitle[2]), 4, 64);
    }
  }

  const songMetaMatch = code.match(/song\s*\(\s*\{([^}]*)\}/);
  if (songMetaMatch) {
    const body = songMetaMatch[1] ?? "";
    const tMatch = body.match(/title\s*:\s*["'`]([^"'`]+)["'`]/);
    if (tMatch?.[1]) title = tMatch[1].trim();
    const bMatch = body.match(/bpm\s*:\s*(\d+(?:\.\d+)?)/);
    if (bMatch?.[1]) bpm = clamp(Math.round(Number(bMatch[1])), 60, 200);
    const barsMatch = body.match(/bars\s*:\s*(\d+)/);
    if (barsMatch?.[1]) totalBars = clamp(Number(barsMatch[1]), 4, 64);
  }

  const cpmMatch = code.match(/setcpm\s*\(\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*\)/);
  if (cpmMatch?.[1]) {
    const num = Number(cpmMatch[1]);
    const div = cpmMatch[2] ? Number(cpmMatch[2]) : 1;
    const derived = div > 1 ? num : num * 4;
    if (Number.isFinite(derived) && derived > 0) {
      bpm = clamp(Math.round(derived), 60, 200);
    }
  }

  // Parse tracks per line
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();
    const lineNo = i + 1;
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
      continue;
    }
    if (
      trimmed.startsWith("import ") ||
      trimmed.startsWith("setcpm") ||
      trimmed.startsWith("export default") ||
      trimmed === "});" ||
      trimmed === "})" ||
      trimmed === "}"
    ) {
      continue;
    }

    if (format === "module") {
      const constMatch = trimmed.match(/^const\s+(_?[A-Za-z][A-Za-z0-9_]*)\s*=\s*(.+)$/);
      if (constMatch?.[1] && constMatch[2]) {
        tracks.push(
          parseTrackMetadata(constMatch[1], constMatch[2], lineNo, totalBars, tracks.length, diagnostics),
        );
      }
      continue;
    }

    const labelMatch = trimmed.match(/^(_?[A-Za-z][A-Za-z0-9_]*)\s*:\s*(.+)$/);
    if (labelMatch?.[1] && labelMatch[2]) {
      tracks.push(
        parseTrackMetadata(labelMatch[1], labelMatch[2], lineNo, totalBars, tracks.length, diagnostics),
      );
    } else if (/^(_?[A-Za-z][A-Za-z0-9_]*)\s*:/.test(trimmed)) {
      diagnostics.push({
        line: lineNo,
        message: "Track label has no pattern expression.",
        severity: "error",
      });
    } else {
      diagnostics.push({
        line: lineNo,
        message: 'Expected a track label like `kick: s("bd*4")` or `setcpm(138 / 4)`.',
        severity: "warning",
      });
    }
  }

  // Ensure totalBars covers the furthest scheduled bar
  for (const track of tracks) {
    for (const r of track.ranges) {
      if (r.end > totalBars) {
        totalBars = Math.min(64, Math.ceil(r.end / 4) * 4);
      }
    }
  }

  return {
    format,
    title,
    bpm,
    totalBars,
    tracks,
    diagnostics,
  };
}

export function isTrackActiveAtBar(track: WalzerTrack, bar: number, intensity: number): boolean {
  if (track.muted) return false;
  if (intensity + 0.001 < track.minIntensity) return false;
  return track.ranges.some((r) => bar >= r.start && bar <= r.end);
}

export function compileWalzerToStrudel(
  parsed: ParsedWalzerSong,
  options?: { intensity?: number; bar?: number; useAllBars?: boolean },
): string {
  const intensity = options?.intensity ?? 1;
  const bar = options?.bar ?? 1;
  const useAllBars = options?.useAllBars ?? true;

  const active = parsed.tracks.filter((track) => {
    if (track.muted) return false;
    if (intensity + 0.001 < track.minIntensity) return false;
    if (useAllBars) return true;
    return track.ranges.some((r) => bar >= r.start && bar <= r.end);
  });

  if (active.length === 0) return "silence";
  if (active.length === 1) return active[0]!.strudelExpr;
  return `stack(\n  ${active.map((t) => t.strudelExpr).join(",\n  ")}\n)`;
}

export function formatWalzerSong(parsed: ParsedWalzerSong, targetFormat: WalzerFormat): string {
  if (targetFormat === "labels") {
    const header = [
      `// song: ${parsed.title} · ${parsed.totalBars} bars`,
      `setcpm(${parsed.bpm} / 4)`,
      "",
    ];
    const padWidth = Math.max(
      6,
      ...parsed.tracks.map((t) => t.rawName.length + 1),
    );
    const body = parsed.tracks.map((t) => {
      const label = `${t.rawName}:`.padEnd(padWidth + 1, " ");
      return `${label}${t.expr}`;
    });
    return [...header, ...body].join("\n");
  }

  const lines = [
    `import { s, note, song, setcpm } from "walzerjs";`,
    "",
    `setcpm(${parsed.bpm} / 4);`,
    "",
    ...parsed.tracks.map((t) => `const ${t.rawName} = ${t.expr};`),
    "",
    `export default song({ title: "${parsed.title.replace(/"/g, "'")}", bpm: ${parsed.bpm}, bars: ${parsed.totalBars} }, {`,
    ...parsed.tracks.map((t) => `  ${t.rawName},`),
    `});`,
  ];
  return lines.join("\n");
}

export function toggleWalzerFormat(code: string): string {
  const parsed = parseWalzerSong(code);
  const nextFormat: WalzerFormat = parsed.format === "labels" ? "module" : "labels";
  return formatWalzerSong(parsed, nextFormat);
}

function rewriteTrackLine(
  code: string,
  trackName: string,
  transform: (rawName: string, expr: string) => { rawName: string; expr: string },
): string {
  const parsed = parseWalzerSong(code);
  const lines = code.split(/\r?\n/);
  const target = parsed.tracks.find((t) => t.name === trackName);
  if (!target) return code;

  const idx = target.line - 1;
  const original = lines[idx];
  if (original === undefined) return code;

  const updated = transform(target.rawName, target.expr);
  if (parsed.format === "module") {
    lines[idx] = `const ${updated.rawName} = ${updated.expr};`;
    // Also update export object reference if mute status changed
    if (updated.rawName !== target.rawName) {
      for (let i = idx + 1; i < lines.length; i++) {
        const l = lines[i] ?? "";
        if (l.trim() === `${target.rawName},` || l.trim() === target.rawName) {
          lines[i] = l.replace(target.rawName, updated.rawName);
          break;
        }
      }
    }
  } else {
    const colonPos = original.indexOf(":");
    const spacing = Math.max(1, colonPos >= 0 ? original.slice(colonPos + 1).search(/\S/) : 1);
    const pad = " ".repeat(Math.max(1, spacing));
    lines[idx] = `${updated.rawName}:${pad}${updated.expr}`;
  }
  return lines.join("\n");
}

export function updateTrackDuring(
  code: string,
  trackName: string,
  startBar: number,
  endBar: number,
): string {
  const sBar = Math.max(1, Math.round(startBar));
  const eBar = Math.max(sBar, Math.round(endBar));
  const spec = sBar === eBar ? `${sBar}` : `${sBar}-${eBar}`;
  return rewriteTrackLine(code, trackName, (rawName, expr) => {
    const nextExpr = /\.during\s*\(\s*["'`][^"'`]*["'`]\s*\)/.test(expr)
      ? expr.replace(/\.during\s*\(\s*["'`][^"'`]*["'`]\s*\)/, `.during("${spec}")`)
      : `${expr}.during("${spec}")`;
    return { rawName, expr: nextExpr };
  });
}

export function updateTrackGain(code: string, trackName: string, gain: number): string {
  const g = Number(clamp(gain, 0, 1.4).toFixed(2));
  return rewriteTrackLine(code, trackName, (rawName, expr) => {
    const nextExpr = /\.gain\s*\(\s*[\d.]+\s*\)/.test(expr)
      ? expr.replace(/\.gain\s*\(\s*[\d.]+\s*\)/, `.gain(${g})`)
      : `${expr}.gain(${g})`;
    return { rawName, expr: nextExpr };
  });
}

export function toggleTrackMute(code: string, trackName: string): string {
  return rewriteTrackLine(code, trackName, (rawName, expr) => {
    const nextRaw = rawName.startsWith("_") ? rawName.slice(1) : `_${rawName}`;
    return { rawName: nextRaw, expr };
  });
}

export function appendWalzerTrack(code: string, baseName: string, expr: string): string {
  const parsed = parseWalzerSong(code);
  const cleanBase = baseName.replace(/[^A-Za-z0-9_]/g, "") || "track";
  const existing = new Set(parsed.tracks.map((t) => t.name));
  let name = cleanBase;
  let counter = 2;
  while (existing.has(name)) {
    name = `${cleanBase}${counter++}`;
  }
  const cleanExpr = expr.replace(/;\s*$/, "").trim();
  const nextParsed: ParsedWalzerSong = {
    ...parsed,
    tracks: [
      ...parsed.tracks,
      parseTrackMetadata(name, cleanExpr, parsed.tracks.length + 4, parsed.totalBars, parsed.tracks.length, []),
    ],
  };
  return formatWalzerSong(nextParsed, parsed.format);
}

export function removeWalzerTrack(code: string, trackName: string): string {
  const parsed = parseWalzerSong(code);
  const nextParsed: ParsedWalzerSong = {
    ...parsed,
    tracks: parsed.tracks.filter((t) => t.name !== trackName),
  };
  return formatWalzerSong(nextParsed, parsed.format);
}
