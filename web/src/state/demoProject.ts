import type { Channel, Group, Pad, Project, Scene } from "./types";

/** Column identity: group colour plus the short header used on the Play grid. */
export interface ColumnMeta {
  col: number;
  /** lowercase text; Play CSS uppercases it (and the M0 smoke test reads it) */
  name: string;
  group: Group;
}

export const COLUMNS: readonly ColumnMeta[] = [
  { col: 0, name: "drums", group: "drums" },
  { col: 1, name: "perc", group: "drums" },
  { col: 2, name: "bass", group: "bass" },
  { col: 3, name: "synth", group: "synth" },
  { col: 4, name: "lead", group: "synth" },
  { col: 5, name: "sample", group: "sample" },
  { col: 6, name: "fx", group: "fx" },
  { col: 7, name: "ai", group: "ai" },
];

interface PadSeed {
  id: string;
  label: string;
  code: string;
  locked?: boolean;
  aiTouched?: boolean;
}

/**
 * Prefilled with the flagship "Solar Horizon (Psy 2026 · 140 BPM)" demo stems
 * in F# Phrygian Dominant (F#, G, A#, B, C#, D, E).
 * All patterns use Strudel's bundled synth/noise sources (sbd, white, pink,
 * sine/sawtooth/square/triangle) so every combination plays offline immediately.
 */
const PAD_SEEDS: readonly (readonly (PadSeed | null)[])[] = [
  // Row 0 — 01 · INTRO (Atmospheric Intro)
  [
    { id: "kick-4x4", label: "PSY KICK", code: 's("sbd*4").decay(0.22).penv(62).distort(0.35)', locked: true },
    { id: "offbeat", label: "SHMR HATS", code: 's("~ white ~ white").decay(0.08).hpf(7800).gain(0.55)' },
    { id: "sub-roll", label: "SUB PULSE", code: 'note("~ fs1 fs1 fs1").fast(4).s("sawtooth").lpf(1100).lpq(5).decay(0.08).sustain(0).distort(0.2)' },
    { id: "pad-warm", label: "ATMOS PAD", code: 'note("<[fs3,as3,cs4] [g3,b3,d4]>").s("sawtooth").lpf(sine.range(420,2200).slow(8)).room(0.75).decay(0.9).sustain(0.65)' },
    { id: "arp-16", label: "FM TEASE", code: 'note("fs4 ~ as4 ~ cs5 ~ d5 ~").s("sawtooth").lpf(sine.range(950,3600).slow(4)).lpq(6).delay(0.4).room(0.4).decay(0.11)' },
    { id: "break", label: "FM ZAPS", code: 'note("~ fs5 ~ cs5 ~ g5 ~ ~").s("square").lpf(2800).lpq(9).delay(0.38).decay(0.05)' },
    { id: "riser", label: "INTRO SWP", code: 's("white*16").lpf(saw.range(260,6400).slow(4)).lpq(4).decay(0.04)' },
    { id: "ai-intro", label: "AI HORIZN", code: 'note("fs3 ~ g3 ~ cs4 ~ as3 ~").s("sawtooth").lpf(1650).lpq(7).delay(0.4).room(0.55).decay(0.12)', aiTouched: true },
  ],
  // Row 1 — 02 · BUILD (Tension Build)
  [
    { id: "kick-hard", label: "BLD KICK", code: 's("sbd*4").decay(0.24).penv(54).lpf(1600).distort(0.45)' },
    { id: "clap-909", label: "16TH ROLL", code: 's("white*16").decay(0.035).hpf(1600).gain(saw.range(0.25,0.95).slow(2))' },
    { id: "acid-303", label: "BASS SWP", code: 'note("~ fs1 fs1 fs1 ~ fs1 g1 fs1").fast(2).s("sawtooth").lpf(saw.range(380,2600).slow(4)).lpq(6).decay(0.085).sustain(0).distort(0.28)' },
    { id: "hoover", label: "ACID 303", code: 'note("fs3 g3 as3 cs4 as3 g3 fs3 ~").s("sawtooth").lpf(sine.range(480,3400).slow(2)).lpq(13).delay(0.38).decay(0.11).distort(0.42)' },
    { id: "stab-chrd", label: "PHRYG STB", code: 'note("~ [fs3,as3,cs4] ~ ~ ~ [g3,b3,d4] ~ ~").s("sawtooth").lpf(1900).lpq(5).delay(0.45).room(0.5).decay(0.16)' },
    { id: "vox-chop", label: "909 CLAP", code: 's("~ white ~ white").decay(0.13).hpf(1200).lpf(4400).room(0.35)' },
    { id: "sidechain", label: "TENSN RZR", code: 's("white*16").lpf(saw.range(320,9000).slow(2)).lpq(5).decay(0.045)' },
    { id: "ai-groove", label: "AI ACID", code: 'note("fs2 ~ fs2 g2 cs3 ~ as2 g2").s("sawtooth").lpf(sine.range(420,2400).slow(4)).lpq(11).decay(0.11)', aiTouched: true },
  ],
  // Row 2 — 03 · DROP A (Mainstage Drop A)
  [
    { id: "break-kck", label: "DROP KICK", code: 's("sbd*4").decay(0.22).penv(68).distort(0.55)' },
    { id: "hat-16", label: "909 DRIVE", code: 's("white*16").decay(0.028).hpf(8400).gain("0.28 0.55 0.78 0.42")' },
    { id: "reese-bs", label: "K-B-B-B", code: 'note("~ fs1 fs1 fs1 ~ fs1 fs1 fs1 ~ fs1 g1 fs1 ~ fs1 as1 cs2").s("sawtooth").lpf(1650).lpq(5).decay(0.08).sustain(0).distort(0.28)', locked: true },
    { id: "rave-lead", label: "SOLAR FM", code: 'note("fs4 ~ as4 cs5 ~ d5 cs5 as4").s("sawtooth").lpf(sine.range(1200,4200).slow(2)).lpq(6).delay(0.38).room(0.35).decay(0.13)' },
    { id: "bell-plk", label: "ACID LINE", code: 'note("fs3 g3 as3 cs4 d4 cs4 as3 g3").s("sawtooth").fast(2).lpf(sine.range(600,3800).slow(2)).lpq(13).delay(0.34).decay(0.08).distort(0.38)' },
    { id: "amen-cut", label: "PSY PERC", code: 's("white(5,16)").decay(0.05).hpf(2200).delay(0.25).distort(0.35)' },
    { id: "noise-swp", label: "ZAP ECHO", code: 'note("fs5 ~ ~ g5 ~ ~ cs5 ~").s("square").lpf(3200).lpq(9).delay(0.45).decay(0.05)' },
    { id: "ai-fill", label: "AI DROP", code: 's("white*16").decay(0.032).hpf(saw.range(2000,8800)).delay(0.25)' },
  ],
  // Row 3 — 04 · CLIMAX (Peak Climax)
  [
    { id: "half-time", label: "PEAK KICK", code: 's("sbd*4").decay(0.25).penv(72).distort(0.75)' },
    { id: "ride-8", label: "CLMX RIDE", code: 's("white*8").decay(0.075).hpf(6200).gain("0.42 0.72")' },
    { id: "sub-drop", label: "PEAK BASS", code: 'note("~ fs1 fs1 fs1 ~ fs1 g1 fs1 ~ fs1 as1 cs2 ~ fs1 d2 cs2").s("sawtooth").lpf(2000).lpq(6).decay(0.08).sustain(0).distort(0.35)' },
    { id: "chord-90s", label: "HORZN PAD", code: 'note("<[fs3,as3,cs4,fs4] [g3,b3,d4,g4]>").s("sawtooth").lpf(2400).room(0.65).decay(0.7).sustain(0.65)' },
    { id: "drone-fm", label: "GATE ARP", code: 'note("fs4 as4 cs5 fs5 cs5 as4 g4 d5 fs4 as4 cs5 fs5 g5 fs5 d5 cs5").s("square").lpf(2900).lpq(5).delay(0.36).decay(0.07)' },
    { id: "horn-hit", label: "TOM CSCD", code: 's("sbd*8").decay(0.11).n("0 2 1 3").hpf(110).delay(0.2)' },
    { id: "tape-stop", label: "GATE CHOP", code: 's("white*16").lpf(2400).hpf(500).decay(0.03)' },
    { id: "ai-break", label: "AI CLIMAX", code: 'note("fs5 ~ as5 cs6 ~ g5 ~ ~").s("sine").room(0.7).delay(0.45).decay(0.22)' },
  ],
  // Row 4 — 05 · BREAK (Psy Breakdown)
  [
    { id: "tom-fill", label: "HALF KICK", code: 's("sbd*2").decay(0.42).penv(50).distort(0.35)' },
    { id: "shaker", label: "PSY SHKR", code: 's("white*16").decay(0.022).hpf(8400)' },
    { id: "fm-bass", label: "SUB DROP", code: 'note("fs1").s("sine").decay(1.2).sustain(0)' },
    { id: "detune-sw", label: "DETUN SAW", code: 'note("fs3").s("sawtooth").detune(sine.range(0,35).slow(4)).lpf(1600).room(0.6).decay(0.55)' },
    { id: "break-arp", label: "ECHO ARP", code: 'note("fs4 ~ cs5 ~ g4 ~ d5 ~").s("triangle").lpf(2400).delay(0.5).room(0.6).decay(0.18)' },
    { id: "siren-dub", label: "PSY SIREN", code: 'note("fs4").s("square").detune(sine.range(0,500).slow(2)).delay(0.5).room(0.55).decay(0.35)' },
    { id: "reverb-th", label: "CAVERN FX", code: 's("white*2").lpf(1600).room(0.88).decay(0.5)' },
    { id: "ai-textur", label: "AI ATMOS", code: 's("pink*2").lpf(sine.range(300,2400).slow(4)).room(0.75).decay(0.4)' },
  ],
  // Row 5 — 06 · OUTRO (Festival Outro)
  [
    { id: "snare-rll", label: "OUT KICK", code: 's("sbd*4").decay(0.22).penv(56).lpf(1100)' },
    { id: "rimshot", label: "909 RIM", code: 's("white(5,16)").decay(0.035).hpf(2200)' },
    { id: "outro-sub", label: "OUT SUB", code: 'note("~ fs1 ~ fs1").fast(2).s("sine").lpf(420).decay(0.18).sustain(0)' },
    { id: "octave-up", label: "PHRYG OCT", code: 'note("<fs4 g4 cs5 as4>").s("sawtooth").lpf(2400).lpq(6).delay(0.4).decay(0.14)' },
    { id: "outro-arp", label: "ARP FADE", code: 'note("fs4 as4 cs5 ~").s("triangle").lpf(1800).delay(0.48).room(0.65).decay(0.16)' },
    { id: "outro-hat", label: "OPEN HAT", code: 's("~ white ~ white").decay(0.16).hpf(6800).gain(0.45)' },
    { id: "bitcrush", label: "GLITCH CR", code: 's("white*8").crush(4).decay(0.05)' },
    { id: "ai-outro", label: "AI OUTRO", code: 'note("<fs2 cs2>").s("sine").room(0.85).decay(1).sustain(0)' },
  ],
];

const SCENE_NAMES = ["INTRO", "BUILD", "DROP A", "CLIMAX", "BREAK", "OUTRO"] as const;

export function createDemoProject(): Project {
  const pads: Pad[] = [];
  PAD_SEEDS.forEach((rowSeeds, row) => {
    rowSeeds.forEach((seed, col) => {
      if (!seed) return;
      const column = COLUMNS[col];
      if (!column) return;
      pads.push({
        id: seed.id,
        col,
        row,
        label: seed.label,
        group: column.group,
        kind: "code",
        code: seed.code,
        mode: "loop",
        quantize: "now",
        locked: seed.locked ?? false,
        aiTouched: seed.aiTouched ?? false,
        source: "code",
      });
    });
  });

  const channels: Channel[] = COLUMNS.map((column) => ({
    col: column.col,
    gain: [0.92, 0.78, 0.85, 0.72, 0.68, 0.65, 0.58, 0.6][column.col] ?? 0.7,
    pan: 0,
    lpf: 18000,
    muted: false,
    solo: false,
    aiAllowed: column.group === "ai" || column.group === "bass" || column.group === "synth" || column.group === "drums",
  }));

  const scenes: Scene[] = SCENE_NAMES.map((name, row) => ({ id: `scene-${row + 1}`, name, row }));

  return {
    version: 1,
    pads,
    scenes,
    channels,
    master: { bpm: 140, volume: 0.85, filter: 18000, reverb: 0.16 },
    masterCode: "",
    safeLoopPadId: "kick-4x4",
    reduceMotion: false,
  };
}
