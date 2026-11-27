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
    { id: "kick-4x4", label: "KICK 4X4", code: 's("sbd*4").decay(0.32).penv(38)', locked: true },
    { id: "offbeat", label: "OFFBEAT", code: 's("white*8").decay(0.035).hpf(7000)' },
    { id: "sub-roll", label: "SUB ROLL", code: 'note("c2*4").s("sine").decay(0.35)' },
    { id: "pad-warm", label: "PAD WARM", code: 'note("<c3 eb3 g3 bb3>").s("sawtooth").lpf(900).room(0.5).decay(0.6).sustain(0.4)' },
    { id: "arp-16", label: "ARP 16", code: 'note("c4 eb4 g4 bb4 c5 bb4 g4 eb4").s("triangle").fast(2).lpf(3500).decay(0.06)' },
    { id: "break", label: "BREAK", code: 's("white*4").decay(0.04).hpf(2500)' },
    { id: "riser", label: "RISER", code: 's("white*16").lpf(saw.range(300,7000).slow(4)).decay(0.04)' },
    { id: "ai-intro", label: "AI INTRO", code: 'note("<c3 eb3 g3>").s("sawtooth").lpf(700).room(0.7).decay(0.5).sustain(0.3)', aiTouched: true },
  ],
  [
    { id: "kick-hard", label: "KICK HARD", code: 's("sbd*4").decay(0.45).penv(60).distort(1.2)' },
    { id: "clap-909", label: "CLAP 909", code: 's("white(3,8)").decay(0.12).hpf(1600)' },
    { id: "acid-303", label: "ACID 303", code: 'note("c2 c2 eb2 g1 c2 bb1 g1 eb2").s("sawtooth").lpf(sine.range(250,1600).slow(2)).lpq(9).decay(0.12).sustain(0)' },
    { id: "hoover", label: "HOOVER", code: 'note("<c4 eb4 g4>").s("sawtooth").detune(20).lpf(1600).room(0.3).decay(0.3)' },
    { id: "stab-chrd", label: "STAB CHRD", code: 'note("<[c4,eb4,g4] [bb3,d4,f4]>").s("square").lpf(1800).room(0.3).decay(0.15)' },
    { id: "vox-chop", label: "VOX CHOP", code: 'note("c4 eb4 g4").s("sawtooth").lpf(1200).room(0.3).decay(0.12)' },
    { id: "sidechain", label: "SIDECHAIN", code: 's("white*8").lpf(300).decay(0.08)' },
    { id: "ai-groove", label: "AI GROOVE", code: 'note("c2*4").s("triangle").lpf(sine.range(400,900).slow(4)).decay(0.2)', aiTouched: true },
  ],
  [
    { id: "break-kck", label: "BREAK KCK", code: 's("sbd*3").decay(0.2).penv(28)' },
    { id: "hat-16", label: "HAT 16TH", code: 's("white*16").decay(0.02).hpf(9000)' },
    { id: "reese-bs", label: "REESE BS", code: 'note("c2*2").s("sawtooth").detune(12).lpf(420).decay(0.4).sustain(0.6)', locked: true },
    { id: "rave-lead", label: "RAVE LEAD", code: 'note("c4 eb4 g4 bb4 c5 bb4 g4 eb4").s("square").fast(2).lpf(3000).decay(0.08)' },
    { id: "bell-plk", label: "BELL PLK", code: 'note("c5 eb5 g5 bb5").s("sine").decay(0.25)' },
    { id: "amen-cut", label: "AMEN CUT", code: 's("white(7,16)").decay(0.05).hpf(1800)' },
    { id: "noise-swp", label: "NOISE SWP", code: 's("white*8").hpf(sine.range(500,7000).slow(2)).decay(0.05)' },
    { id: "ai-fill", label: "AI FILL", code: 's("white*8").decay(0.04).hpf(3000)' },
  ],
  [
    { id: "half-time", label: "HALF TIME", code: 's("sbd*4").slow(2).decay(0.5).penv(45)' },
    { id: "ride-8", label: "RIDE 8TH", code: 's("white*4").decay(0.09).hpf(5000)' },
    { id: "sub-drop", label: "SUB DROP", code: 'note("c1").s("sine").decay(1.2).sustain(0)' },
    { id: "chord-90s", label: "CHORD 90S", code: 'note("<[c4,eb4,g4] [bb3,d4,f4]>").s("triangle").room(0.4).decay(0.4)' },
    { id: "drone-fm", label: "DRONE FM", code: 'note("c3").s("triangle").lpf(600).room(0.6).decay(0.8).sustain(0.6)' },
    { id: "horn-hit", label: "HORN HIT", code: 'note("c3").s("sawtooth").lpf(900).decay(0.3)' },
    { id: "tape-stop", label: "TAPE STOP", code: 's("white*4").lpf(200).decay(0.4)' },
    { id: "ai-break", label: "AI BREAK", code: 's("white(3,8)").decay(0.08).hpf(1500)' },
  ],
  [
    { id: "tom-fill", label: "TOM FILL", code: 's("sbd*8").decay(0.12).n("0 2 1 3")' },
    { id: "shaker", label: "SHAKER", code: 's("white*12").decay(0.025).hpf(8000)' },
    { id: "fm-bass", label: "FM BASS", code: 'note("c2 eb2 g1 bb1").s("triangle").lpf(700).decay(0.18)' },
    { id: "detune-sw", label: "DETUNE SW", code: 'note("c4").s("sawtooth").detune(sine.range(0,30).slow(4)).lpf(1400).decay(0.5)' },
    null,
    { id: "siren-dub", label: "SIREN DUB", code: 'note("c4").s("square").detune(sine.range(0,600).slow(2)).room(0.5).decay(0.4)' },
    { id: "reverb-th", label: "REVERB TH", code: 's("white*2").room(0.8).decay(0.5)' },
    { id: "ai-textur", label: "AI TEXTUR", code: 's("white*2").lpf(sine.range(300,2000).slow(4)).room(0.6).decay(0.4)' },
  ],
  [
    { id: "snare-rll", label: "SNARE RLL", code: 's("white*16").decay(0.05).hpf(1200)' },
    { id: "rimshot", label: "RIMSHOT", code: 's("white(5,16)").decay(0.04).hpf(2000)' },
    null,
    { id: "octave-up", label: "OCTAVE UP", code: 'note("<c5 eb5 g5 bb5>").s("square").lpf(2200).decay(0.2)' },
    null,
    null,
    { id: "bitcrush", label: "BITCRUSH", code: 's("white*8").crush(4).decay(0.05)' },
    { id: "ai-outro", label: "AI OUTRO", code: 'note("<c3 g2>").s("sine").room(0.8).decay(1).sustain(0)' },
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
    gain: [0.9, 0.75, 0.8, 0.7, 0.65, 0.6, 0.55, 0.55][column.col] ?? 0.7,
    pan: 0,
    lpf: 18000,
    muted: false,
    solo: false,
    aiAllowed: column.group === "ai",
  }));

  const scenes: Scene[] = SCENE_NAMES.map((name, row) => ({ id: `scene-${row + 1}`, name, row }));

  return {
    version: 1,
    pads,
    scenes,
    channels,
    master: { bpm: 132, volume: 0.85, filter: 18000, reverb: 0.12 },
    masterCode: "",
    safeLoopPadId: "kick-4x4",
    reduceMotion: false,
  };
}
