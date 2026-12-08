export interface WalzerTemplate {
  id: string;
  name: string;
  genre: "techno" | "psytrance" | "psycho" | "acid";
  bpm: number;
  summary: string;
  code: string;
}

export interface SoundBoardBlock {
  id: string;
  label: string;
  trackName: string;
  category: "Drums" | "Bass" | "Acid" | "Psy FX" | "Stabs";
  genre: "techno" | "psytrance" | "psycho" | "acid";
  color: string;
  previewSampleId: string;
  expr: string;
}

export const WALZER_TEMPLATES: WalzerTemplate[] = [
  {
    id: "berlin-peak",
    name: "Berlin Warehouse 138",
    genre: "techno",
    bpm: 138,
    summary: "Driving 909 kick, sub-bass rumble, offbeat hats, and hypnotic acid tension.",
    code: `// song: Berlin Warehouse 138 · 16 bars
setcpm(138 / 4)

kick:    s("bd*4").gain(0.95).lpf(1800).during("1-16")
rumble:  note("f1*16").s("sawtooth").lpf(155).room(0.45).gain(0.62).duck(0.6).during("1-16")
hats:    s("~ hh ~ hh").fast(2).hpf(4200).gain(0.42).intensity(0.25).during("3-16")
clap:    s("~ cp ~ cp").room(0.32).gain(0.55).intensity(0.35).during("5-16")
acid303: note("f2 ~ f2 g#2 f2 c3 ~ d#2").s("sawtooth").lpf(sine.range(420, 2400).slow(4)).lpq(11).distort(0.35).gain(0.54).duck(0.45).intensity(0.5).during("5-16")
dubStab: note("[f3,g#3,c4,d#4] ~ ~ ~ ~ [f3,c4] ~ ~").s("sawtooth").lpf(1500).delay(0.45).delaytime(0.375).room(0.5).gain(0.42).intensity(0.65).during("9-16")`,
  },
  {
    id: "fullon-psy",
    name: "Full-On Psytrance 144",
    genre: "psytrance",
    bpm: 144,
    summary: "Laser psy kick with rolling K-B-B-B triplet bass, FM squelches, and Goa arpeggio.",
    code: `// song: Full-On Psytrance 144 · 16 bars
setcpm(144 / 4)

kick:    s("bd*4").gain(0.98).during("1-16")
psybass: note("~ f1 f1 f1 ~ f1 f1 f1 ~ f1 f1 f1 ~ f1 g#1 f1").s("sawtooth").lpf(720).lpq(6).gain(0.76).duck(0.5).during("1-16")
hats:    s("hh*8").hpf(5500).gain(0.34).intensity(0.25).during("3-16")
squelch: note("f3 ~ f#3 ~ c4 ~ f#3 g#3").s("sawtooth").lpf(sine.range(380, 4200).fast(2)).lpq(14).delay(0.35).gain(0.48).intensity(0.45).during("5-16")
goaArp:  note("f4 f#4 a4 c5 f#4 a4 c5 d#5").fast(2).s("triangle").lpf(3400).delay(0.42).delaytime(0.1875).room(0.4).gain(0.44).intensity(0.7).during("9-16")
_riser:  note("f3 g3 a3 c4").slow(4).s("sawtooth").lpf(sine.range(300, 5000).slow(4)).room(0.7).gain(0.36).during("13-16")`,
  },
  {
    id: "dark-psycho",
    name: "Dark Psy / Forest 150",
    genre: "psycho",
    bpm: 150,
    summary: "Relentless 150 BPM nocturnal forest grooves with twisted FM glitches and sub drones.",
    code: `// song: Dark Psy / Forest 150 · 16 bars
setcpm(150 / 4)

kick:    s("bd*4").distort(0.25).gain(0.98).during("1-16")
psybass: note("~ e1 e1 e1 ~ e1 f1 e1 ~ e1 e1 e1 ~ e1 g1 f1").s("sawtooth").lpf(620).lpq(7).gain(0.78).duck(0.55).during("1-16")
glitch:  note("e4 f4 ~ bb4 e5 ~ f4 ~").fast(2).s("square").lpf(sine.range(500, 4800).fast(4)).lpq(16).jux(rev).delay(0.38).gain(0.44).intensity(0.4).during("5-16")
perc:    s("rim ~ [hh hh] ~ perc ~ hh ~").fast(2).hpf(2400).gain(0.42).intensity(0.3).during("3-16")
drone:   note("[e2,f2,b2]").slow(4).s("sawtooth").lpf(650).room(0.75).gain(0.38).duck(0.6).during("1-16")`,
  },
  {
    id: "acid-rave",
    name: "Acid 303 Warehouse 136",
    genre: "acid",
    bpm: 136,
    summary: "Screaming resonant TB-303 basslines locked over crunchy industrial 909 percussion.",
    code: `// song: Acid 303 Warehouse 136 · 16 bars
setcpm(136 / 4)

kick:    s("bd*4").distort(0.2).gain(0.96).during("1-16")
acid303: note("a1 a1 a2 g1 a1 c2 ~ d2").fast(2).s("sawtooth").lpf(sine.range(320, 3200).slow(2)).lpq(15).distort(0.48).gain(0.72).duck(0.45).during("1-16")
clap:    s("~ cp ~ cp").room(0.28).gain(0.6).intensity(0.25).during("3-16")
openHat: s("~ oh ~ oh").fast(2).hpf(4000).gain(0.45).intensity(0.35).during("5-16")
scream:  note("a3 ~ c4 a3 e4 ~ g4 e4").s("square").lpf(sine.range(700, 4500).slow(4)).lpq(13).delay(0.35).gain(0.44).intensity(0.65).during("9-16")`,
  },
  {
    id: "hypnotic-dub",
    name: "Hypnotic Dub Techno 132",
    genre: "techno",
    bpm: 132,
    summary: "Deep subterranean sub pulse with echoing minor-9th chord stabs and crisp shuffle.",
    code: `// song: Hypnotic Dub Techno 132 · 16 bars
setcpm(132 / 4)

kick:    s("bd*4").lpf(1400).gain(0.92).during("1-16")
sub:     note("c1 ~ c1 ~ ~ c1 ~ g1").s("sine").gain(0.76).duck(0.65).during("1-16")
dubStab: note("~ [c3,eb3,g3,bb3] ~ ~ ~ ~ [c3,eb3,g3] ~").s("sawtooth").lpf(1200).delay(0.55).delaytime(0.375).room(0.65).gain(0.52).during("1-16")
shaker:  s("hh*16").hpf(6200).gain(0.26).intensity(0.25).during("5-16")
arp:     note("c4 eb4 g4 bb4 g4 eb4").s("triangle").lpf(2200).delay(0.45).room(0.5).gain(0.38).intensity(0.6).during("9-16")`,
  },
];

export const SOUNDBOARD_BLOCKS: SoundBoardBlock[] = [
  {
    id: "sb-kick",
    label: "909 Peak Kick",
    trackName: "kick",
    category: "Drums",
    genre: "techno",
    color: "#b6ff3b",
    previewSampleId: "kickPunch",
    expr: 's("bd*4").gain(0.96).during("1-16")',
  },
  {
    id: "sb-rumble",
    label: "Berlin Sub Rumble",
    trackName: "rumble",
    category: "Bass",
    genre: "techno",
    color: "#7be820",
    previewSampleId: "kickSub",
    expr: 'note("f1*16").s("sawtooth").lpf(160).room(0.45).gain(0.62).duck(0.6).during("1-16")',
  },
  {
    id: "sb-psybass",
    label: "Psy Rolling K-B-B-B",
    trackName: "psybass",
    category: "Bass",
    genre: "psytrance",
    color: "#22d3ee",
    previewSampleId: "bassSaw",
    expr: 'note("~ f1 f1 f1 ~ f1 f1 f1 ~ f1 f1 f1 ~ f1 g#1 f1").s("sawtooth").lpf(740).lpq(6).gain(0.76).duck(0.5).during("1-16")',
  },
  {
    id: "sb-acid303",
    label: "Acid 303 Squelch",
    trackName: "acid303",
    category: "Acid",
    genre: "acid",
    color: "#f43f5e",
    previewSampleId: "bassGlide",
    expr: 'note("f2 ~ f2 g#2 f2 c3 ~ d#2").s("sawtooth").lpf(sine.range(380, 2900).slow(4)).lpq(14).distort(0.42).gain(0.58).during("5-16")',
  },
  {
    id: "sb-hats",
    label: "Offbeat 909 Hats",
    trackName: "hats",
    category: "Drums",
    genre: "techno",
    color: "#fbbf24",
    previewSampleId: "hatOpen",
    expr: 's("~ oh ~ oh").fast(2).hpf(4200).gain(0.44).intensity(0.25).during("3-16")',
  },
  {
    id: "sb-clap",
    label: "Warehouse Clap",
    trackName: "clap",
    category: "Drums",
    genre: "techno",
    color: "#fb923c",
    previewSampleId: "snareClap",
    expr: 's("~ cp ~ cp").room(0.32).gain(0.58).intensity(0.3).during("5-16")',
  },
  {
    id: "sb-fm",
    label: "Psy FM Glitch",
    trackName: "squelch",
    category: "Psy FX",
    genre: "psycho",
    color: "#d946ef",
    previewSampleId: "fxLaser",
    expr: 'note("f3 f#3 ~ c4 f#3 ~ g#3 ~").fast(2).s("sawtooth").lpf(sine.range(450, 4400).fast(2)).lpq(15).jux(rev).delay(0.35).gain(0.46).during("5-16")',
  },
  {
    id: "sb-dub",
    label: "Dub Minor-9 Stab",
    trackName: "dubStab",
    category: "Stabs",
    genre: "techno",
    color: "#38bdf8",
    previewSampleId: "melMinor",
    expr: 'note("~ [f3,g#3,c4,d#4] ~ ~ ~ ~ [f3,c4] ~").s("sawtooth").lpf(1400).delay(0.5).delaytime(0.375).room(0.55).gain(0.46).during("5-16")',
  },
  {
    id: "sb-goa",
    label: "Goa Phrygian Arp",
    trackName: "goaArp",
    category: "Psy FX",
    genre: "psytrance",
    color: "#a855f7",
    previewSampleId: "melArpUp",
    expr: 'note("f4 f#4 a4 c5 f#4 a4 c5 d#5").fast(2).s("triangle").lpf(3200).delay(0.4).room(0.4).gain(0.44).intensity(0.55).during("9-16")',
  },
  {
    id: "sb-drone",
    label: "Dark Forest Drone",
    trackName: "drone",
    category: "Psy FX",
    genre: "psycho",
    color: "#6366f1",
    previewSampleId: "melPad",
    expr: 'note("[e2,f2,b2]").slow(4).s("sawtooth").lpf(650).room(0.75).gain(0.38).duck(0.6).during("1-16")',
  },
  {
    id: "sb-perc",
    label: "Tribal Industrial Perc",
    trackName: "perc",
    category: "Drums",
    genre: "psycho",
    color: "#f97316",
    previewSampleId: "tomLow",
    expr: 's("rim ~ perc ~ [rim hh] ~ perc ~").fast(2).hpf(1800).gain(0.46).intensity(0.35).during("5-16")',
  },
  {
    id: "sb-riser",
    label: "Tension Filter Riser",
    trackName: "riser",
    category: "Stabs",
    genre: "acid",
    color: "#ec4899",
    previewSampleId: "fxSweepUp",
    expr: 'note("f3 g3 a3 c4").slow(4).s("sawtooth").lpf(sine.range(300, 5200).slow(4)).room(0.65).gain(0.42).during("13-16")',
  },
];
