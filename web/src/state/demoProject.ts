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

// All patterns use Strudel's bundled synth/noise sources (sbd, white, pink,
// sine/saw/square/triangle) so nothing is fetched at runtime. Verified in
// superdough/synth.mjs registerSynthSounds().
const PAD_SEEDS: readonly (readonly (PadSeed | null)[])[] = [
  [
    { id: "kick-4x4", label: "PSY KICK", code: 's("sbd*4").decay(0.24).penv(58).distort(0.35)', locked: true },
    { id: "offbeat", label: "909 HATS", code: 's("~ white ~ white").decay(0.09).hpf(7800).gain(0.55)' },
    { id: "sub-roll", label: "PSY ROLL", code: 'note("~ f1 f1 f1").fast(4).s("sawtooth").lpf(1450).lpq(6).decay(0.085).sustain(0).distort(0.2)' },
    { id: "pad-warm", label: "PSY DRONE", code: 'note("<[f2,c3,gb3] [eb2,bb2,f3]>").s("sawtooth").lpf(sine.range(380,1400).slow(8)).room(0.7).decay(0.8).sustain(0.6)' },
    { id: "arp-16", label: "GOA ARP", code: 'note("f4 gb4 a4 c5 db5 c5 a4 gb4").s("sawtooth").fast(2).lpf(sine.range(900,4200).slow(4)).lpq(5).delay(0.35).decay(0.07)' },
    { id: "break", label: "CLAP 909", code: 's("~ white ~ white").decay(0.14).hpf(1200).lpf(4200).room(0.35)' },
    { id: "riser", label: "RISER UP", code: 's("white*16").lpf(saw.range(280,8200).slow(4)).lpq(4).decay(0.045)' },
    { id: "ai-intro", label: "AI PSY", code: 'note("f3 ~ gb3 ~ c4 ~ a3 ~").s("sawtooth").lpf(1600).lpq(7).delay(0.4).room(0.5).decay(0.12)', aiTouched: true },
  ],
  [
    { id: "kick-hard", label: "BRLN KICK", code: 's("sbd*4").decay(0.38).penv(48).distort(1.4)' },
    { id: "clap-909", label: "SHUF 16TH", code: 's("white*16").decay(0.025).hpf(8600).gain("0.25 0.45 0.7 0.4")' },
    { id: "acid-303", label: "ACID 303", code: 'note("f1 f1 ab1 c2 f1 eb2 c2 ab1").s("sawtooth").lpf(sine.range(260,2400).slow(2)).lpq(13).decay(0.11).sustain(0).distort(0.45)' },
    { id: "hoover", label: "FM SQUEL", code: 'note("f3 ~ c4 gb3 ~ a3 f4 ~").s("sawtooth").lpf(sine.range(500,3600).fast(2)).lpq(11).delay(0.35).room(0.35).decay(0.09)' },
    { id: "stab-chrd", label: "DUB STAB", code: 'note("~ [f3,ab3,c4,eb4] ~ ~ ~ [eb3,g3,bb3] ~ ~").s("sawtooth").lpf(1600).lpq(4).delay(0.48).room(0.55).decay(0.16)' },
    { id: "vox-chop", label: "PSY ZAP", code: 'note("f5 ~ c5 ~ gb5 ~ ~ ~").s("square").lpf(2800).lpq(10).delay(0.4).decay(0.05)' },
    { id: "sidechain", label: "RMBL SUB", code: 's("sbd*8").lpf(170).room(0.7).decay(0.18).gain("0.1 0.85")' },
    { id: "ai-groove", label: "AI ACID", code: 'note("f2 ~ f2 ab2 c2 ~ eb2 c2").s("sawtooth").lpf(sine.range(380,1900).slow(4)).lpq(10).decay(0.12)', aiTouched: true },
  ],
  [
    { id: "break-kck", label: "DARK KICK", code: 's("sbd*4").decay(0.28).penv(68).distort(0.8)' },
    { id: "hat-16", label: "TECH RIDE", code: 's("white*8").decay(0.07).hpf(6200).gain("0.35 0.65")' },
    { id: "reese-bs", label: "DARK REES", code: 'note("<f1 eb1>").s("sawtooth").detune(16).lpf(480).lpq(3).decay(0.5).sustain(0.7)', locked: true },
    { id: "rave-lead", label: "RAVE LEAD", code: 'note("f4 ab4 c5 eb5 f5 eb5 c5 ab4").s("square").fast(2).lpf(3200).delay(0.3).decay(0.08)' },
    { id: "bell-plk", label: "FM BELL", code: 'note("f5 ~ gb5 c6 ~ eb5 ~ ~").s("sine").room(0.75).delay(0.45).decay(0.28)' },
    { id: "amen-cut", label: "IND PERC", code: 's("white(5,16)").decay(0.055).hpf(1800).distort(0.5)' },
    { id: "noise-swp", label: "NOISE SWP", code: 's("white*8").hpf(sine.range(450,7600).slow(2)).decay(0.055)' },
    { id: "ai-fill", label: "AI FILL", code: 's("white*16").decay(0.035).hpf(saw.range(1800,8000))' },
  ],
  [
    { id: "half-time", label: "HALF TIME", code: 's("sbd*2").decay(0.5).penv(48).distort(0.4)' },
    { id: "ride-8", label: "METAL HAT", code: 's("white*8").decay(0.08).hpf(5400).distort(0.25)' },
    { id: "sub-drop", label: "SUB DROP", code: 'note("f1").s("sine").decay(1.2).sustain(0)' },
    { id: "chord-90s", label: "RAVE CHRD", code: 'note("<[f3,ab3,c4] [eb3,g3,bb3]>").s("sawtooth").lpf(2200).room(0.45).decay(0.32)' },
    { id: "drone-fm", label: "DRK DRONE", code: 'note("f2").s("triangle").lpf(550).room(0.75).decay(0.9).sustain(0.7)' },
    { id: "horn-hit", label: "WAREHOUSE", code: 'note("f2 ~ ~ ~").s("sawtooth").lpf(1100).room(0.6).decay(0.35)' },
    { id: "tape-stop", label: "GATE CHOP", code: 's("white*16").lpf(1800).hpf(400).decay(0.03)' },
    { id: "ai-break", label: "AI BREAK", code: 's("white(3,8)").decay(0.08).hpf(1600).delay(0.35)' },
  ],
  [
    { id: "tom-fill", label: "TRIBL TOM", code: 's("sbd*8").decay(0.12).n("0 2 1 3").hpf(90)' },
    { id: "shaker", label: "PSY SHKR", code: 's("white*16").decay(0.022).hpf(8400)' },
    { id: "fm-bass", label: "FM GROWL", code: 'note("f1 ~ gb1 f1 ~ c2 gb1 f1").s("sawtooth").lpf(900).lpq(8).distort(0.4).decay(0.14)' },
    { id: "detune-sw", label: "DETUN SAW", code: 'note("f3").s("sawtooth").detune(sine.range(0,35).slow(4)).lpf(1500).room(0.5).decay(0.5)' },
    null,
    { id: "siren-dub", label: "DUB SIREN", code: 'note("f4").s("square").detune(sine.range(0,600).slow(2)).delay(0.5).room(0.55).decay(0.35)' },
    { id: "reverb-th", label: "CAVERN FX", code: 's("white*2").lpf(1600).room(0.88).decay(0.5)' },
    { id: "ai-textur", label: "AI ATMOS", code: 's("pink*2").lpf(sine.range(300,2400).slow(4)).room(0.7).decay(0.4)' },
  ],
  [
    { id: "snare-rll", label: "BUILD RLL", code: 's("white*16").decay(0.045).hpf(1400).gain(saw.range(0.2,0.95).slow(2))' },
    { id: "rimshot", label: "909 RIM", code: 's("white(5,16)").decay(0.035).hpf(2200)' },
    null,
    { id: "octave-up", label: "PSY OCTV", code: 'note("<f4 gb4 c5 eb5>").s("sawtooth").lpf(2600).lpq(6).delay(0.35).decay(0.14)' },
    null,
    null,
    { id: "bitcrush", label: "GLITCH CR", code: 's("white*8").crush(4).decay(0.05)' },
    { id: "ai-outro", label: "AI OUTRO", code: 'note("<f2 c2>").s("sine").room(0.85).decay(1).sustain(0)' },
  ],
];

const SCENE_NAMES = ["OPEN", "BUILD", "ACID", "PEAK", "BREAK", "OUTRO"] as const;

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
        quantize: "cycle",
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
    master: { bpm: 138, volume: 0.85, filter: 18000, reverb: 0.16 },
    masterCode: "",
    safeLoopPadId: "kick-4x4",
    reduceMotion: false,
  };
}
