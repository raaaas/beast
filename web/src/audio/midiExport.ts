export type MidiRole = "drums" | "bass" | "lead" | "arp";

export interface MidiNoteEvent {
  /** 16th-note step index (0..31 across 2 bars) */
  step: number;
  /** length in 16th-note steps (1..16) */
  durationSteps: number;
  /** MIDI pitch 0..127 (GM drums when role === "drums") */
  midi: number;
  /** MIDI velocity 1..127 */
  velocity: number;
}

export interface MidiTrackSpec {
  name: string;
  role: MidiRole;
  /** 0-indexed MIDI channel (9 = GM percussion) */
  channel: number;
  notes: MidiNoteEvent[];
}

export const SCALE_INTERVALS: Record<string, number[]> = {
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  phrygian_dominant: [0, 1, 4, 5, 7, 8, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};

const NOTE_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

export function rootNameToPc(root: string): number {
  const norm = root.trim().toLowerCase().replace("♭", "b").replace("♯", "#");
  const aliases: Record<string, number> = {
    c: 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, f: 5,
    "f#": 6, gb: 6, g: 7, "g#": 8, ab: 8, a: 9, "a#": 10, bb: 10, b: 11,
  };
  return aliases[norm] ?? 5; // Default F
}

export function pcToRootName(pc: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return names[((pc % 12) + 12) % 12] ?? "F";
}

export function midiToStrudelNote(midi: number): string {
  const m = Math.max(12, Math.min(108, Math.round(midi)));
  const n = NOTE_NAMES[m % 12] ?? "c";
  const oct = Math.floor(m / 12) - 1;
  return `${n}${oct}`;
}

export function snapMidiToScale(midi: number, rootPc: number, scaleName: string): number {
  const key = scaleName.toLowerCase().replace(/[\s-]+/g, "_");
  const intervals = SCALE_INTERVALS[key] ?? SCALE_INTERVALS.phrygian!;
  const allowed = new Set(intervals.map((i) => (rootPc + i) % 12));
  const rounded = Math.max(24, Math.min(96, Math.round(midi)));
  if (allowed.has(rounded % 12)) return rounded;

  for (let delta = 1; delta <= 6; delta++) {
    if (allowed.has((rounded + delta) % 12)) return rounded + delta;
    if (allowed.has((rounded - delta + 12) % 12)) return rounded - delta;
  }
  return rounded;
}

function clampToRegister(midi: number, role: MidiRole): number {
  if (role === "drums") {
    // Normalize into clean GM drum kit pitches
    if (midi <= 37) return 36; // Kick
    if (midi <= 40) return 38; // Snare/Clap
    if (midi <= 44) return 42; // Closed Hat
    return 46; // Open Hat
  }
  const [lo, hi] =
    role === "bass" ? [33, 52] : role === "lead" ? [55, 79] : [60, 84];
  let m = Math.round(midi);
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

export function cleanMusicalTrack(
  track: MidiTrackSpec,
  rootPc: number,
  scaleName: string,
  totalSteps = 32,
): MidiTrackSpec {
  const dedupe = new Map<string, MidiNoteEvent>();
  for (const raw of track.notes) {
    const step = Math.max(0, Math.min(totalSteps - 1, Math.round(raw.step)));
    const durationSteps = Math.max(1, Math.min(totalSteps - step, Math.round(raw.durationSteps || 1)));
    const velocity = Math.max(35, Math.min(127, Math.round(raw.velocity || 96)));
    const baseMidi = clampToRegister(raw.midi, track.role);
    const midi =
      track.role === "drums"
        ? baseMidi
        : snapMidiToScale(baseMidi, rootPc, scaleName);

    const k = `${step}:${midi}`;
    const existing = dedupe.get(k);
    if (!existing || velocity > existing.velocity) {
      dedupe.set(k, { step, durationSteps, midi, velocity });
    }
  }
  const notes = Array.from(dedupe.values()).sort((a, b) => a.step - b.step || a.midi - b.midi);
  return {
    ...track,
    channel: track.role === "drums" ? 9 : Math.max(0, Math.min(15, track.channel)),
    notes,
  };
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes: number[] = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function pushU16(out: number[], v: number) {
  out.push((v >> 8) & 0xff, v & 0xff);
}

function pushU32(out: number[], v: number) {
  out.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
}

function pushChunk(out: number[], tag: string, payload: number[]) {
  for (let i = 0; i < 4; i++) out.push(tag.charCodeAt(i));
  pushU32(out, payload.length);
  for (const b of payload) out.push(b);
}

function asciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    out.push(text.charCodeAt(i) & 0x7f);
  }
  return out;
}

/** Build a genuine Standard MIDI File Format 1 (.mid) with tempo track and multi-channel tracks. */
export function buildMidiFile(bpm: number, tracks: MidiTrackSpec[], ppq = 480): Uint8Array {
  const safeBpm = Math.max(60, Math.min(200, bpm || 138));
  const usPerQuarter = Math.round(60_000_000 / safeBpm);
  const ticksPerStep = Math.round(ppq / 4); // 16th note

  const out: number[] = [];

  // Header chunk: MThd (format 1, N+1 tracks, ppq)
  const header: number[] = [];
  pushU16(header, 1);
  pushU16(header, tracks.length + 1);
  pushU16(header, ppq);
  pushChunk(out, "MThd", header);

  // Track 0: Tempo & Time Signature meta track
  const tempoTrack: number[] = [
    // Delta 0: Set Tempo FF 51 03 tt tt tt
    0x00, 0xff, 0x51, 0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff,
    // Delta 0: Time Signature 4/4
    0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08,
    // End of track
    0x00, 0xff, 0x2f, 0x00,
  ];
  pushChunk(out, "MTrk", tempoTrack);

  // Musical Tracks
  for (const track of tracks) {
    const ch = Math.max(0, Math.min(15, track.role === "drums" ? 9 : track.channel));
    const events: { tick: number; order: number; bytes: number[] }[] = [];

    for (const n of track.notes) {
      const startTick = Math.max(0, Math.round(n.step * ticksPerStep));
      const endTick = Math.max(startTick + 10, Math.round((n.step + Math.max(1, n.durationSteps)) * ticksPerStep) - 6);
      const pitch = Math.max(0, Math.min(127, Math.round(n.midi)));
      const vel = Math.max(1, Math.min(127, Math.round(n.velocity)));
      events.push({ tick: startTick, order: 1, bytes: [0x90 | ch, pitch, vel] });
      events.push({ tick: endTick, order: 0, bytes: [0x80 | ch, pitch, 0x00] });
    }

    events.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const payload: number[] = [];
    // Track Name Meta Event (FF 03 len text)
    const nameBytes = asciiBytes(track.name.slice(0, 32));
    payload.push(0x00, 0xff, 0x03, ...encodeVlq(nameBytes.length), ...nameBytes);

    let lastTick = 0;
    for (const ev of events) {
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      payload.push(...encodeVlq(delta), ...ev.bytes);
    }

    // End of Track
    payload.push(0x00, 0xff, 0x2f, 0x00);
    pushChunk(out, "MTrk", payload);
  }

  return new Uint8Array(out);
}

function trackToMiniNotes(track: MidiTrackSpec, steps = 16): string {
  const slots = Array<string>(steps).fill("~");
  for (const n of track.notes) {
    if (n.step >= steps) continue;
    const idx = Math.max(0, Math.min(steps - 1, n.step));
    if (track.role === "drums") {
      const sym = n.midi <= 37 ? "bd" : n.midi <= 40 ? "cp" : n.midi <= 44 ? "hh" : "oh";
      slots[idx] = slots[idx] === "~" ? sym : `[${slots[idx]},${sym}]`;
    } else {
      slots[idx] = midiToStrudelNote(n.midi);
    }
  }
  return slots.join(" ");
}

export function midiTracksToPadCodes(tracks: MidiTrackSpec[]): {
  drums: string;
  bass: string;
  synth: string;
  ai: string;
} {
  const drumsTrack = tracks.find((t) => t.role === "drums");
  const bassTrack = tracks.find((t) => t.role === "bass");
  const leadTrack = tracks.find((t) => t.role === "lead");
  const arpTrack = tracks.find((t) => t.role === "arp");

  const drums = drumsTrack
    ? `s("${trackToMiniNotes(drumsTrack, 16)}").gain(0.94)`
    : 's("bd*4, ~ cp ~ cp, ~ oh ~ oh").gain(0.92)';
  const bass = bassTrack
    ? `note("${trackToMiniNotes(bassTrack, 16)}").s("sawtooth").lpf(720).lpq(7).distort(0.28).gain(0.76)`
    : 'note("~ f1 f1 f1 ~ f1 f1 f1").s("sawtooth").lpf(700).gain(0.75)';
  const synth = leadTrack
    ? `note("${trackToMiniNotes(leadTrack, 16)}").s("sawtooth").lpf(1850).lpq(11).delay(0.35).room(0.35).gain(0.55)`
    : 'note("f3 ~ g#3 c4").s("sawtooth").lpf(1800).delay(0.35).gain(0.5)';
  const ai = arpTrack
    ? `note("${trackToMiniNotes(arpTrack, 16)}").s("triangle").lpf(3200).delay(0.4).room(0.42).gain(0.48)`
    : 'note("f4 f#4 a4 c5").fast(2).s("triangle").delay(0.4).gain(0.45)';

  return { drums, bass, synth, ai };
}

export function midiTracksToWalzer(bpm: number, title: string, tracks: MidiTrackSpec[]): string {
  const pads = midiTracksToPadCodes(tracks);
  return [
    `// song: ${title} · 16 bars`,
    `setcpm(${Math.round(bpm)} / 4)`,
    "",
    `drums:  ${pads.drums}.during("1-16")`,
    `bass:   ${pads.bass}.duck(0.5).during("1-16")`,
    `lead:   ${pads.synth}.intensity(0.35).during("5-16")`,
    `arp:    ${pads.ai}.intensity(0.6).during("9-16")`,
  ].join("\n");
}
