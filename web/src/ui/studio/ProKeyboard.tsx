import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { liveSynth, midiToNoteName, type ArpMode } from "../../synth/liveSynth";

export type ScaleId = "phrygian" | "phrygianDom" | "minor" | "harmonicMinor" | "chromatic";

export const SCALES: Record<ScaleId, { label: string; intervals: number[] }> = {
  phrygian: { label: "Phrygian (Psy)", intervals: [0, 1, 3, 5, 7, 8, 10] },
  phrygianDom: { label: "Phrygian Dom (Goa)", intervals: [0, 1, 4, 5, 7, 8, 10] },
  minor: { label: "Natural Minor (Techno)", intervals: [0, 2, 3, 5, 7, 8, 10] },
  harmonicMinor: { label: "Harmonic Minor (Dark)", intervals: [0, 2, 3, 5, 7, 8, 11] },
  chromatic: { label: "Chromatic (All)", intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

const ROOT_LABELS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// White & black layout over 2 octaves (24 semitones)
const WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEYS: { semitone: number; leftPct: number }[] = [
  { semitone: 1, leftPct: 4.5 },
  { semitone: 3, leftPct: 11.7 },
  { semitone: 6, leftPct: 26.0 },
  { semitone: 8, leftPct: 33.1 },
  { semitone: 10, leftPct: 40.3 },
  { semitone: 13, leftPct: 54.5 },
  { semitone: 15, leftPct: 61.7 },
  { semitone: 18, leftPct: 76.0 },
  { semitone: 20, leftPct: 83.1 },
  { semitone: 22, leftPct: 90.3 },
];

const QWERTY_MAP: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
};

interface ProKeyboardProps {
  bpm: number;
  rootPc?: number;
  scaleId?: ScaleId;
  onRootChange?: (pc: number) => void;
  onScaleChange?: (scale: ScaleId) => void;
  onNotePlay?: (midi: number) => void;
}

export function ProKeyboard({
  bpm,
  rootPc = 5, // F (classic Techno/Psy root)
  scaleId = "phrygian",
  onRootChange,
  onScaleChange,
  onNotePlay,
}: ProKeyboardProps) {
  const [octave, setOctave] = useState(2); // C2..B3 (MIDI 36..59)
  const [scaleLock, setScaleLock] = useState(false);
  const [hold, setHold] = useState(false);
  const [arpMode, setArpMode] = useState<ArpMode>("off");
  const [pressed, setPressed] = useState<number[]>([]);
  const pointerDownRef = useRef(false);
  const activeNotesRef = useRef<Set<number>>(new Set());
  const arpIndexRef = useRef(0);

  const baseMidi = (octave + 1) * 12; // oct 2 => MIDI 36 (C2)

  const scaleSet = useMemo(() => {
    const intervals = SCALES[scaleId].intervals;
    return new Set(intervals.map((i) => (rootPc + i) % 12));
  }, [rootPc, scaleId]);

  const snapMidi = (midi: number): number => {
    if (!scaleLock || scaleId === "chromatic") return midi;
    if (scaleSet.has(midi % 12)) return midi;
    for (let d = 1; d <= 6; d++) {
      if (scaleSet.has((midi + d) % 12)) return midi + d;
      if (scaleSet.has((midi - d + 12) % 12)) return midi - d;
    }
    return midi;
  };

  function triggerDown(rawMidi: number) {
    const midi = snapMidi(rawMidi);
    if (hold && activeNotesRef.current.has(midi)) {
      activeNotesRef.current.delete(midi);
      liveSynth.noteOff(midi);
      setPressed(Array.from(activeNotesRef.current));
      return;
    }
    activeNotesRef.current.add(midi);
    setPressed(Array.from(activeNotesRef.current));
    onNotePlay?.(midi);
    if (arpMode === "off") {
      liveSynth.noteOn(midi, 0.88);
    }
  }

  function triggerUp(rawMidi: number) {
    if (hold) return;
    const midi = snapMidi(rawMidi);
    activeNotesRef.current.delete(midi);
    setPressed(Array.from(activeNotesRef.current));
    if (arpMode === "off") {
      liveSynth.noteOff(midi);
    }
  }

  function clearHold() {
    activeNotesRef.current.clear();
    setPressed([]);
    liveSynth.allNotesOff();
  }

  // Built-in 16th-note club Arpeggiator
  useEffect(() => {
    if (arpMode === "off") return;
    const stepMs = Math.max(60, Math.round((60000 / Math.max(60, bpm)) / 4));
    const id = window.setInterval(() => {
      const notes = Array.from(activeNotesRef.current).sort((a, b) => a - b);
      if (notes.length === 0) return;
      let note = notes[0]!;
      if (arpMode === "up") {
        note = notes[arpIndexRef.current % notes.length]!;
      } else if (arpMode === "down") {
        note = notes[notes.length - 1 - (arpIndexRef.current % notes.length)]!;
      } else {
        // Psy16 rolling octave bounce
        const idx = arpIndexRef.current % (notes.length * 2);
        const base = notes[idx % notes.length]!;
        note = idx % 4 === 0 ? base : idx % 4 === 3 ? base + 12 : base;
      }
      arpIndexRef.current++;
      liveSynth.noteOn(note, 0.85, (stepMs / 1000) * 0.72);
    }, stepMs);
    return () => window.clearInterval(id);
  }, [arpMode, bpm]);

  // Computer keyboard shortcuts (when not typing inside an input/textarea)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const offset = QWERTY_MAP[e.key.toLowerCase()];
      if (offset !== undefined) {
        triggerDown(baseMidi + offset);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const offset = QWERTY_MAP[e.key.toLowerCase()];
      if (offset !== undefined) {
        triggerUp(baseMidi + offset);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [baseMidi, hold, arpMode, scaleLock, rootPc, scaleId]);

  const whiteKeys: number[] = [];
  for (let oct = 0; oct < 2; oct++) {
    for (const off of WHITE_OFFSETS) {
      whiteKeys.push(baseMidi + oct * 12 + off);
    }
  }

  return (
    <section
      aria-label="Pro 2-octave performance keyboard"
      class="flex flex-col rounded-sm border border-outline bg-surface"
    >
      {/* Keyboard Header Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline px-3 py-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-label text-[11px] font-semibold uppercase tracking-wider text-primary">
            PRO KEYBOARD
          </span>

          <div class="flex items-center gap-1 rounded-sm border border-outline bg-background p-0.5">
            <button
              type="button"
              onClick={() => setOctave((o) => Math.max(0, o - 1))}
              class="h-6 w-7 rounded-sm font-mono text-xs text-on-surface hover:bg-surface-raised"
              title="Octave down"
            >
              -
            </button>
            <span class="px-1.5 font-mono text-[11px] text-on-surface">OCT {octave}</span>
            <button
              type="button"
              onClick={() => setOctave((o) => Math.min(5, o + 1))}
              class="h-6 w-7 rounded-sm font-mono text-xs text-on-surface hover:bg-surface-raised"
              title="Octave up"
            >
              +
            </button>
          </div>

          <select
            aria-label="Keyboard root note"
            value={rootPc}
            onChange={(e) => onRootChange?.(Number((e.target as HTMLSelectElement).value))}
            class="h-7 rounded-sm border border-outline bg-surface-raised px-2 font-mono text-xs text-on-surface"
          >
            {ROOT_LABELS.map((lbl, idx) => (
              <option key={lbl} value={idx}>
                Root: {lbl}
              </option>
            ))}
          </select>

          <select
            aria-label="Keyboard scale"
            value={scaleId}
            onChange={(e) => onScaleChange?.((e.target as HTMLSelectElement).value as ScaleId)}
            class="h-7 rounded-sm border border-outline bg-surface-raised px-2 font-label text-xs text-on-surface"
          >
            {(Object.keys(SCALES) as ScaleId[]).map((id) => (
              <option key={id} value={id}>
                {SCALES[id].label}
              </option>
            ))}
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScaleLock((v) => !v)}
            class={`h-7 rounded-sm border px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider ${
              scaleLock
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
          >
            SCALE LOCK
          </button>

          <button
            type="button"
            onClick={() => {
              if (hold) clearHold();
              setHold((v) => !v);
            }}
            class={`h-7 rounded-sm border px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider ${
              hold
                ? "border-primary bg-primary/20 text-primary"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
          >
            HOLD
          </button>

          <select
            aria-label="Arpeggiator mode"
            value={arpMode}
            onChange={(e) => setArpMode((e.target as HTMLSelectElement).value as ArpMode)}
            class="h-7 rounded-sm border border-outline bg-surface-raised px-2 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface"
          >
            <option value="off">ARP: OFF</option>
            <option value="up">ARP: UP 16TH</option>
            <option value="down">ARP: DOWN 16TH</option>
            <option value="psy16">ARP: PSY ROLL</option>
          </select>

          {pressed.length > 0 ? (
            <button
              type="button"
              onClick={clearHold}
              class="h-7 rounded-sm border border-rose-500/60 bg-rose-500/15 px-2 font-label text-[10px] font-bold uppercase text-rose-300"
            >
              ALL OFF
            </button>
          ) : null}
        </div>
      </div>

      {/* 2-Octave Piano Surface (iPad touch-ready + glide) */}
      <div
        class="relative h-[132px] select-none touch-none bg-[#07080d] p-1.5"
        onPointerUp={() => {
          pointerDownRef.current = false;
        }}
        onPointerLeave={() => {
          pointerDownRef.current = false;
        }}
      >
        <div class="relative flex h-full w-full gap-[2px]">
          {whiteKeys.map((midi) => {
            const pc = midi % 12;
            const inScale = scaleSet.has(pc);
            const isRoot = pc === rootPc;
            const isDown = pressed.includes(midi);
            return (
              <button
                key={midi}
                type="button"
                aria-label={`Piano key ${midiToNoteName(midi)}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  pointerDownRef.current = true;
                  triggerDown(midi);
                }}
                onPointerEnter={() => {
                  if (pointerDownRef.current) triggerDown(midi);
                }}
                onPointerUp={() => triggerUp(midi)}
                onPointerLeave={() => {
                  if (pointerDownRef.current) triggerUp(midi);
                }}
                class={`relative flex flex-1 flex-col items-center justify-end rounded-b-sm border pb-2 transition-colors ${
                  isDown
                    ? "border-primary bg-primary text-[#0a0b10]"
                    : isRoot
                      ? "border-primary/60 bg-[#dfe8cf] text-[#0b0d14] hover:bg-[#ebf5da]"
                      : inScale
                        ? "border-outline/70 bg-[#e8ecf4] text-[#111520] hover:bg-white"
                        : "border-outline/50 bg-[#9da5b8] text-[#1a1f2e] opacity-75"
                }`}
              >
                {isRoot ? (
                  <span class="mb-1 h-1.5 w-1.5 rounded-full bg-[#0a0b10]" />
                ) : inScale && !isDown ? (
                  <span class="mb-1 h-1 w-1 rounded-full bg-cyan-600" />
                ) : null}
                <span class="font-mono text-[10px] font-bold uppercase">
                  {midiToNoteName(midi)}
                </span>
              </button>
            );
          })}

          {/* Black sharps/flats */}
          {BLACK_KEYS.map(({ semitone, leftPct }) => {
            const midi = baseMidi + semitone;
            const pc = midi % 12;
            const inScale = scaleSet.has(pc);
            const isRoot = pc === rootPc;
            const isDown = pressed.includes(midi);
            return (
              <button
                key={midi}
                type="button"
                aria-label={`Piano key ${midiToNoteName(midi)}`}
                style={{ left: `${leftPct}%`, width: "4.6%" }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  pointerDownRef.current = true;
                  triggerDown(midi);
                }}
                onPointerEnter={(e) => {
                  e.stopPropagation();
                  if (pointerDownRef.current) triggerDown(midi);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  triggerUp(midi);
                }}
                onPointerLeave={() => {
                  if (pointerDownRef.current) triggerUp(midi);
                }}
                class={`absolute top-0 z-10 flex h-[62%] flex-col items-center justify-end rounded-b-sm border pb-1.5 shadow-md transition-colors ${
                  isDown
                    ? "border-primary bg-primary text-[#0a0b10]"
                    : isRoot
                      ? "border-primary bg-[#232f18] text-primary"
                      : inScale
                        ? "border-cyan-500/50 bg-[#151a26] text-cyan-200 hover:bg-[#1f2738]"
                        : "border-black bg-[#0d1017] text-on-surface-dim/60"
                }`}
              >
                <span class="font-mono text-[9px] font-semibold">
                  {midiToNoteName(midi).replace(/\d+$/, "")}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
