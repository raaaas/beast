import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { getSample } from "../../launchpad/library";
import { liveSynth, midiToNoteName } from "../../synth/liveSynth";
import { ProKeyboard, SCALES, type ScaleId } from "./ProKeyboard";

interface MusicBuilderTabProps {
  bpm: number;
  rootPc: number;
  scaleId: ScaleId;
  onRootChange: (pc: number) => void;
  onScaleChange: (s: ScaleId) => void;
  onSyncToWalzer: (tracks: { name: string; expr: string }[]) => void;
  onToast: (msg: string) => void;
}

interface DrumLane {
  id: string;
  label: string;
  sampleId: string;
  strudelSound: string;
  color: string;
}

const DRUM_LANES: DrumLane[] = [
  { id: "kick", label: "KICK 909", sampleId: "kickPunch", strudelSound: "bd", color: "#b6ff3b" },
  { id: "rumble", label: "SUB RUMBLE", sampleId: "kickSub", strudelSound: "bd", color: "#7be820" },
  { id: "clap", label: "CLAP 909", sampleId: "snareClap", strudelSound: "cp", color: "#fb923c" },
  { id: "ch", label: "CL HAT", sampleId: "hatCls", strudelSound: "hh", color: "#fbbf24" },
  { id: "oh", label: "OPEN HAT", sampleId: "hatOpen", strudelSound: "oh", color: "#f59e0b" },
  { id: "zap", label: "PSY LASER", sampleId: "fxLaser", strudelSound: "perc", color: "#d946ef" },
  { id: "perc", label: "FM PERC", sampleId: "tomLow", strudelSound: "rim", color: "#22d3ee" },
  { id: "ride", label: "RIDE 909", sampleId: "hatRide", strudelSound: "cr", color: "#38bdf8" },
];

type DrumGrid = Record<string, boolean[]>;

function makeEmptyDrums(): DrumGrid {
  const g: DrumGrid = {};
  for (const lane of DRUM_LANES) {
    g[lane.id] = Array<boolean>(16).fill(false);
  }
  return g;
}

function makePresetDrums(preset: "berlin" | "psy" | "forest" | "acid"): DrumGrid {
  const g = makeEmptyDrums();
  const set = (id: string, steps: number[]) => {
    const row = g[id];
    if (!row) return;
    for (const s of steps) row[s] = true;
  };
  if (preset === "berlin") {
    set("kick", [0, 4, 8, 12]);
    set("rumble", [2, 6, 10, 14]);
    set("clap", [4, 12]);
    set("ch", [0, 2, 4, 6, 8, 10, 12, 14]);
    set("oh", [2, 6, 10, 14]);
    set("ride", [0, 2, 4, 6, 8, 10, 12, 14]);
  } else if (preset === "psy") {
    set("kick", [0, 4, 8, 12]);
    set("ch", [0, 2, 4, 6, 8, 10, 12, 14]);
    set("oh", [2, 6, 10, 14]);
    set("clap", [4, 12]);
    set("zap", [3, 11, 15]);
    set("perc", [7, 13]);
  } else if (preset === "forest") {
    set("kick", [0, 4, 8, 12]);
    set("perc", [1, 3, 6, 9, 11, 14]);
    set("zap", [2, 7, 10, 15]);
    set("ch", [0, 2, 5, 8, 10, 13]);
  } else {
    set("kick", [0, 4, 8, 12, 14]);
    set("clap", [4, 12]);
    set("oh", [2, 6, 10, 14]);
    set("perc", [3, 9]);
  }
  return g;
}

export function MusicBuilderTab({
  bpm,
  rootPc,
  scaleId,
  onRootChange,
  onScaleChange,
  onSyncToWalzer,
  onToast,
}: MusicBuilderTabProps) {
  const [drums, setDrums] = useState<DrumGrid>(() => makePresetDrums("psy"));
  // 16 steps holding MIDI note or null
  const [melody, setMelody] = useState<(number | null)[]>(() => {
    const base = 36 + rootPc; // octave 2 root
    return [
      null, base, base, base,
      null, base, base, base + 1,
      null, base, base, base,
      null, base + 3, base + 1, base,
    ];
  });
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const [recMode, setRecMode] = useState(false);
  const [recCursor, setRecCursor] = useState(0);

  const drumsRef = useRef(drums);
  drumsRef.current = drums;
  const melodyRef = useRef(melody);
  melodyRef.current = melody;

  // 8 scale-locked pitches for the piano roll (high to low)
  const scaleNotes = useMemo(() => {
    const intervals = SCALES[scaleId].intervals;
    const base = 36 + rootPc;
    const list: number[] = [];
    for (let i = 0; i < 8; i++) {
      const oct = Math.floor(i / intervals.length);
      const iv = intervals[i % intervals.length] ?? 0;
      list.push(base + oct * 12 + iv);
    }
    return list.reverse();
  }, [rootPc, scaleId]);

  // Step playback engine
  useEffect(() => {
    if (!playing) {
      setStep(-1);
      return;
    }
    const eng = getLaunchpadEngine();
    void eng.init().then(() => eng.resume());
    const stepMs = Math.max(55, Math.round((60000 / Math.max(60, bpm)) / 4));
    let cur = 0;

    const fireStep = () => {
      const s = cur % 16;
      setStep(s);
      const d = drumsRef.current;
      for (const lane of DRUM_LANES) {
        if (d[lane.id]?.[s]) {
          const sample = getSample(lane.sampleId);
          if (sample && eng.isReady()) {
            eng.preview(sample, lane.id === "kick" ? 0.95 : 0.65);
          }
        }
      }
      const note = melodyRef.current[s];
      if (note !== null && note !== undefined) {
        liveSynth.noteOn(note, 0.85, (stepMs / 1000) * 0.78);
      }
      cur++;
    };

    fireStep();
    const id = window.setInterval(fireStep, stepMs);
    return () => window.clearInterval(id);
  }, [playing, bpm]);

  function toggleDrum(laneId: string, s: number) {
    setDrums((prev) => {
      const row = [...(prev[laneId] ?? Array<boolean>(16).fill(false))];
      row[s] = !row[s];
      return { ...prev, [laneId]: row };
    });
  }

  function toggleMelodyCell(midi: number, s: number) {
    setMelody((prev) => {
      const next = [...prev];
      next[s] = next[s] === midi ? null : midi;
      return next;
    });
    liveSynth.noteOn(midi, 0.8, 0.22);
  }

  function applyRiff(kind: "psyRoll" | "acid303" | "goaArp" | "clear") {
    if (kind === "clear") {
      setMelody(Array<number | null>(16).fill(null));
      return;
    }
    const lowToHigh = [...scaleNotes].reverse();
    const r = lowToHigh[0] ?? 41;
    const n2 = lowToHigh[1] ?? r + 1;
    const n3 = lowToHigh[2] ?? r + 3;
    const n4 = lowToHigh[4] ?? r + 7;
    const oct = lowToHigh[7] ?? r + 12;

    if (kind === "psyRoll") {
      setMelody([
        null, r, r, r,
        null, r, r, n2,
        null, r, r, r,
        null, n3, n2, r,
      ]);
      onToast("GENERATED ROLLING PSYTRANCE K-B-B-B BASSLINE");
    } else if (kind === "acid303") {
      setMelody([
        r, null, r, n3,
        r, oct, null, n2,
        r, null, n4, null,
        r, n3, oct, n2,
      ]);
      onToast("GENERATED ACID 303 SQUELCH RIFF");
    } else {
      setMelody([
        r, n2, n3, n4,
        n2, n3, n4, oct,
        r, n3, n4, oct,
        n4, n3, n2, r,
      ]);
      onToast("GENERATED GOA PHRYGIAN ARPEGGIO");
    }
  }

  function syncToWalzer() {
    const tracks: { name: string; expr: string }[] = [];

    // Compile active drum lanes into concise Walzer tracks
    const drumParts: string[] = [];
    for (const lane of DRUM_LANES) {
      const row = drums[lane.id];
      if (!row || !row.some(Boolean)) continue;
      const mini = row.map((on) => (on ? lane.strudelSound : "~")).join(" ");
      drumParts.push(mini);
    }
    if (drumParts.length > 0) {
      tracks.push({
        name: "drums",
        expr: `s("${drumParts.join(", ")}").gain(0.92).during("1-16")`,
      });
    }

    // Compile melodic bass/synth line
    if (melody.some((n) => n !== null)) {
      const noteTokens = melody.map((m) => (m === null ? "~" : midiToNoteName(m))).join(" ");
      tracks.push({
        name: "riff",
        expr: `note("${noteTokens}").s("sawtooth").lpf(1450).lpq(9).distort(0.3).gain(0.74).duck(0.45).during("1-16")`,
      });
    }

    if (tracks.length === 0) {
      onToast("ADD DRUM STEPS OR NOTES BEFORE SYNCING");
      return;
    }
    onSyncToWalzer(tracks);
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      {/* Top Builder Action Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-outline bg-surface px-3 py-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            class={`h-9 rounded-sm px-4 font-label text-xs font-bold uppercase tracking-wider ${
              playing
                ? "bg-rose-500 text-white hover:bg-rose-400"
                : "bg-primary text-[#0a0b10] hover:brightness-110"
            }`}
          >
            {playing ? "STOP GROOVE" : "PLAY GROOVE"}
          </button>

          <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
            DRUM PRESET:
          </span>
          {(
            [
              ["berlin", "BERLIN 4x4"],
              ["psy", "PSYTRANCE"],
              ["forest", "DARK FOREST"],
              ["acid", "ACID BREAK"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setDrums(makePresetDrums(id));
                onToast(`LOADED ${lbl} DRUM PATTERN`);
              }}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={syncToWalzer}
          class="h-9 rounded-sm border border-primary bg-primary/15 px-4 font-label text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary hover:text-[#0a0b10]"
        >
          SYNC TO WALZER STUDIO →
        </button>
      </div>

      {/* 8-Lane Modern Club Drum Sequencer */}
      <section
        aria-label="8-lane club drum sequencer"
        class="rounded-sm border border-outline bg-surface p-2.5"
      >
        <div class="mb-1.5 flex items-center justify-between">
          <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
            8-LANE CLUB DRUM SEQUENCER (16 STEPS)
          </h3>
          <button
            type="button"
            onClick={() => setDrums(makeEmptyDrums())}
            class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim hover:text-rose-300"
          >
            CLEAR DRUMS
          </button>
        </div>

        <div class="flex flex-col gap-0.5 overflow-x-auto">
          {DRUM_LANES.map((lane) => {
            const row = drums[lane.id] ?? [];
            return (
              <div key={lane.id} class="grid min-w-[580px] grid-cols-[106px_1fr] items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const eng = getLaunchpadEngine();
                    void eng.init().then(() => {
                      void eng.resume();
                      const s = getSample(lane.sampleId);
                      if (s) eng.preview(s, 0.85);
                    });
                  }}
                  class="flex items-center gap-1.5 text-left hover:text-primary"
                >
                  <span class="h-3.5 w-1 rounded-full" style={{ backgroundColor: lane.color }} />
                  <span class="font-label text-[10px] font-semibold uppercase text-on-surface">
                    {lane.label}
                  </span>
                </button>

                <div class="grid grid-cols-16 gap-1">
                  {Array.from({ length: 16 }, (_, s) => {
                    const on = Boolean(row[s]);
                    const isHead = s === step;
                    const beatBorder = s % 4 === 0 ? "border-outline" : "border-outline/40";
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-label={`${lane.label} step ${s + 1}`}
                        onClick={() => toggleDrum(lane.id, s)}
                        class={`h-5 rounded-[2px] border transition-colors ${beatBorder} ${
                          isHead ? "ring-1 ring-white" : ""
                        } ${on ? "" : s % 4 === 0 ? "bg-surface-raised" : "bg-background/70"}`}
                        style={on ? { backgroundColor: lane.color } : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Scale-Locked Melodic & Bass Piano Roll */}
      <section
        aria-label="Scale-locked melodic piano roll"
        class="rounded-sm border border-outline bg-surface p-2.5"
      >
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
              BASS & MELODY PIANO ROLL
            </h3>
            <button
              type="button"
              onClick={() => setRecMode((r) => !r)}
              class={`rounded-sm border px-2 py-0.5 font-label text-[10px] font-bold uppercase tracking-wider ${
                recMode
                  ? "border-rose-400 bg-rose-500/25 text-rose-200"
                  : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
              }`}
            >
              {recMode ? `REC STEP ${recCursor + 1}` : "REC FROM KEYS"}
            </button>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyRiff("psyRoll")}
              class="rounded-sm border border-cyan-500/50 bg-cyan-500/10 px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/20"
            >
              PSY K-B-B-B
            </button>
            <button
              type="button"
              onClick={() => applyRiff("acid303")}
              class="rounded-sm border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-wider text-rose-200 hover:bg-rose-500/20"
            >
              ACID 303 RIFF
            </button>
            <button
              type="button"
              onClick={() => applyRiff("goaArp")}
              class="rounded-sm border border-fuchsia-500/50 bg-fuchsia-500/10 px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-wider text-fuchsia-200 hover:bg-fuchsia-500/20"
            >
              GOA ARP
            </button>
            <button
              type="button"
              onClick={() => applyRiff("clear")}
              class="rounded-sm border border-outline bg-surface-raised px-2 py-1 font-label text-[10px] uppercase text-on-surface-dim hover:text-rose-300"
            >
              CLEAR
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-0.5 overflow-x-auto">
          {scaleNotes.map((midi) => {
            const label = midiToNoteName(midi).toUpperCase();
            const isRoot = midi % 12 === rootPc;
            return (
              <div key={midi} class="grid min-w-[580px] grid-cols-[54px_1fr] items-center gap-2">
                <span
                  class={`font-mono text-[11px] font-semibold ${
                    isRoot ? "text-primary" : "text-on-surface-dim"
                  }`}
                >
                  {label}
                </span>
                <div class="grid grid-cols-16 gap-0.5">
                  {Array.from({ length: 16 }, (_, s) => {
                    const active = melody[s] === midi;
                    const isHead = s === step;
                    const isRec = recMode && s === recCursor;
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-label={`${label} step ${s + 1}`}
                        onClick={() => toggleMelodyCell(midi, s)}
                        class={`h-5 rounded-[2px] border transition-colors ${
                          isHead
                            ? "ring-1 ring-white"
                            : isRec
                              ? "ring-1 ring-rose-400"
                              : ""
                        } ${
                          active
                            ? "border-cyan-300 bg-cyan-400"
                            : s % 4 === 0
                              ? "border-outline/50 bg-surface-raised/80 hover:bg-surface-raised"
                              : "border-outline/30 bg-background/60 hover:bg-surface-raised/60"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Playable & Recordable ProKeyboard */}
      <ProKeyboard
        bpm={bpm}
        rootPc={rootPc}
        scaleId={scaleId}
        onRootChange={onRootChange}
        onScaleChange={onScaleChange}
        onNotePlay={(midi) => {
          if (!recMode) return;
          setMelody((prev) => {
            const next = [...prev];
            next[recCursor] = midi;
            return next;
          });
          setRecCursor((c) => (c + 1) % 16);
        }}
      />
    </div>
  );
}
