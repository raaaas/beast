import { useRef, useState } from "preact/hooks";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { getSample } from "../../launchpad/library";
import { liveSynth } from "../../synth/liveSynth";
import { SOUNDBOARD_BLOCKS, type SoundBoardBlock } from "../../walzer/templates";

interface SoundboardFxTabProps {
  onAddWalzerBlock: (block: SoundBoardBlock) => void;
  onToast: (msg: string) => void;
}

const FX_MACROS = [
  { id: "reset", label: "CLEAN CLUB", cutoff: 1, reverb: 0.16, delay: 0.14, drive: 0.08, stutter: false, gate: false },
  { id: "acidSweep", label: "ACID RESO", cutoff: 0.38, reverb: 0.2, delay: 0.35, drive: 0.6, stutter: false, gate: false },
  { id: "dubThrow", label: "DUB ECHO THROW", cutoff: 0.65, reverb: 0.55, delay: 0.72, drive: 0.15, stutter: false, gate: false },
  { id: "cavern", label: "CAVERN WASH", cutoff: 0.45, reverb: 0.85, delay: 0.45, drive: 0.12, stutter: false, gate: false },
  { id: "stutter", label: "PSY STUTTER", cutoff: 0.85, reverb: 0.25, delay: 0.3, drive: 0.35, stutter: true, gate: false },
  { id: "gate", label: "TRANCE GATE", cutoff: 0.9, reverb: 0.32, delay: 0.28, drive: 0.2, stutter: false, gate: true },
];

export function SoundboardFxTab({ onAddWalzerBlock, onToast }: SoundboardFxTabProps) {
  const [xy, setXy] = useState({ x: 0.78, y: 0.25 });
  const [activeMacro, setActiveMacro] = useState("reset");
  const [stutter, setStutter] = useState(false);
  const [gate, setGate] = useState(false);
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  async function triggerBlock(block: SoundBoardBlock) {
    const eng = getLaunchpadEngine();
    if (!eng.isReady()) await eng.init();
    await eng.resume();
    const s = getSample(block.previewSampleId);
    if (s) eng.preview(s, 0.9);
  }

  function applyXy(nx: number, ny: number) {
    const cx = Math.max(0, Math.min(1, nx));
    const cy = Math.max(0, Math.min(1, ny));
    setXy({ x: cx, y: cy });

    const cutoffHz = 120 * Math.pow(140, cx);
    const resonance = 1 + cy * 15;
    liveSynth.setMasterMacro(cutoffHz, resonance, cy * 0.6, cy * 0.55);

    const eng = getLaunchpadEngine();
    if (eng.isReady()) {
      eng.setMasterFx({
        filter: cx,
        reverb: cy * 0.85,
        delay: cy * 0.65,
      });
    }
  }

  function handlePointer(e: PointerEvent) {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = 1 - (e.clientY - rect.top) / rect.height;
    applyXy(nx, ny);
  }

  function applyMacro(macro: (typeof FX_MACROS)[number]) {
    setActiveMacro(macro.id);
    setStutter(macro.stutter);
    setGate(macro.gate);
    setXy({ x: macro.cutoff, y: macro.reverb });

    liveSynth.setMasterMacro(
      120 * Math.pow(140, macro.cutoff),
      1 + macro.drive * 14,
      macro.delay,
      macro.reverb,
    );
    const eng = getLaunchpadEngine();
    if (eng.isReady()) {
      eng.setMasterFx({
        filter: macro.cutoff,
        reverb: macro.reverb,
        delay: macro.delay,
        drive: macro.drive,
        stutter: macro.stutter,
        gate: macro.gate,
      });
    }
    onToast(`FX MACRO: ${macro.label}`);
  }

  return (
    <div class="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[1.25fr_1fr]">
      {/* Instant 12-Pad Live Walzer Soundboard */}
      <section
        aria-label="Live Walzer club soundboard"
        class="flex flex-col gap-2.5 rounded-sm border border-outline bg-surface p-3"
      >
        <div class="flex items-center justify-between">
          <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-primary">
            INSTANT CLUB SOUNDBOARD
          </h3>
          <span class="font-mono text-[10px] text-on-surface-dim">
            Tap pad to fire live · + sends to Walzer code
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SOUNDBOARD_BLOCKS.map((block) => (
            <div
              key={block.id}
              class="flex flex-col justify-between gap-2 rounded-sm border border-outline bg-background/80 p-2.5 hover:border-primary/70"
            >
              <button
                type="button"
                onClick={() => void triggerBlock(block)}
                class="flex flex-col items-start gap-1 text-left"
              >
                <div class="flex w-full items-center justify-between gap-1">
                  <span class="h-1.5 w-8 rounded-full" style={{ backgroundColor: block.color }} />
                  <span class="font-mono text-[9px] uppercase text-on-surface-dim">
                    {block.genre}
                  </span>
                </div>
                <span class="font-label text-xs font-bold text-on-surface">{block.label}</span>
                <span class="font-mono text-[10px] text-on-surface-dim">{block.category}</span>
              </button>

              <button
                type="button"
                onClick={() => onAddWalzerBlock(block)}
                class="h-7 w-full rounded-sm border border-outline bg-surface-raised font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary"
              >
                + TO WALZER
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* iPad XY Kaoss Filter/FX Touch Pad + Performance Macros */}
      <section
        aria-label="XY Kaoss performance FX pad"
        class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-3"
      >
        <div class="flex items-center justify-between">
          <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
            XY KAOSS FILTER & SPACE PAD
          </h3>
          <span class="font-mono text-[11px] text-on-surface-dim">
            CUT {Math.round(xy.x * 100)}% · FX {Math.round(xy.y * 100)}%
          </span>
        </div>

        <div
          ref={padRef}
          role="slider"
          aria-label="XY Filter cutoff and reverb/delay wash"
          aria-valuenow={Math.round(xy.x * 100)}
          tabIndex={0}
          onPointerDown={(e) => {
            draggingRef.current = true;
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            handlePointer(e);
          }}
          onPointerMove={(e) => {
            if (draggingRef.current) handlePointer(e);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          class="relative h-[220px] w-full cursor-crosshair select-none touch-none overflow-hidden rounded-sm border border-outline bg-[#080a12]"
        >
          {/* Precision grid lines */}
          <div class="pointer-events-none absolute inset-0 grid grid-cols-4 grid-rows-4">
            {Array.from({ length: 16 }, (_, i) => (
              <div key={i} class="border border-outline/20" />
            ))}
          </div>

          <span class="pointer-events-none absolute left-2 top-2 font-mono text-[10px] text-cyan-300/80">
            ↑ RESONANCE / DUB SPACE
          </span>
          <span class="pointer-events-none absolute bottom-2 right-2 font-mono text-[10px] text-primary/80">
            FILTER CUTOFF →
          </span>

          {/* Crosshair */}
          <div
            class="pointer-events-none absolute top-0 bottom-0 w-px bg-primary/45"
            style={{ left: `${xy.x * 100}%` }}
          />
          <div
            class="pointer-events-none absolute left-0 right-0 h-px bg-cyan-400/45"
            style={{ top: `${(1 - xy.y) * 100}%` }}
          />
          <div
            class="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/30 shadow-[0_0_20px_rgba(182,255,59,0.75)]"
            style={{ left: `${xy.x * 100}%`, top: `${(1 - xy.y) * 100}%` }}
          />
        </div>

        {/* One-Tap Performance FX Macros */}
        <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {FX_MACROS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => applyMacro(m)}
              class={`h-9 rounded-sm border font-label text-[10px] font-bold uppercase tracking-wider transition-colors ${
                activeMacro === m.id
                  ? "border-primary bg-primary text-[#0a0b10]"
                  : "border-outline bg-surface-raised text-on-surface hover:border-primary"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Quick Gate / Stutter Toggles */}
        <div class="flex gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !stutter;
              setStutter(next);
              const eng = getLaunchpadEngine();
              if (eng.isReady()) eng.setMasterFx({ stutter: next });
            }}
            class={`h-9 flex-1 rounded-sm border font-label text-[11px] font-bold uppercase tracking-wider ${
              stutter
                ? "border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-200"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
          >
            BEAT STUTTER: {stutter ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !gate;
              setGate(next);
              const eng = getLaunchpadEngine();
              if (eng.isReady()) eng.setMasterFx({ gate: next });
            }}
            class={`h-9 flex-1 rounded-sm border font-label text-[11px] font-bold uppercase tracking-wider ${
              gate
                ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
          >
            16TH TRANCE GATE: {gate ? "ON" : "OFF"}
          </button>
        </div>
      </section>
    </div>
  );
}
