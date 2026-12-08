import { useEffect, useRef, useState } from "preact/hooks";
import { getLaunchpadEngine } from "../../launchpad/engine";
import {
  getLiveSynthAnalyser,
  liveSynth,
  patchToWalzerTrackExpr,
  SYNTH_PRESETS,
  type SynthEngineId,
  type SynthPatch,
} from "../../synth/liveSynth";
import { ProKeyboard, type ScaleId } from "./ProKeyboard";

interface SynthLabTabProps {
  bpm: number;
  rootPc: number;
  scaleId: ScaleId;
  onRootChange: (pc: number) => void;
  onScaleChange: (s: ScaleId) => void;
  onExportToWalzer: (trackName: string, expr: string) => void;
  onToast: (msg: string) => void;
}

const ENGINES: { id: SynthEngineId; label: string; tagline: string; accent: string }[] = [
  { id: "acid303", label: "ACID 303", tagline: "Resonant diode-clipped bass & rave lead", accent: "#f43f5e" },
  { id: "psyFm", label: "PSY FM SQUELCH", tagline: "2-Op FM Goa & Dark Forest modulation", accent: "#d946ef" },
  { id: "supersaw", label: "SUPERSAW STAB", tagline: "5-voice detuned warehouse dub chords", accent: "#22d3ee" },
  { id: "kickRumble", label: "KICK & RUMBLE", tagline: "Pitch-drop 909 punch & warehouse sub", accent: "#b6ff3b" },
];

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const display = step < 0.05 ? value.toFixed(2) : step < 1 ? value.toFixed(1) : Math.round(value);
  return (
    <label class="flex flex-col gap-1">
      <div class="flex items-center justify-between text-[11px]">
        <span class="font-label uppercase tracking-wider text-on-surface-dim">{label}</span>
        <span class="font-mono text-on-surface">
          {display}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onInput={(e) => onChange(Number((e.target as HTMLInputElement).value))}
        class="h-1.5 w-full accent-primary"
      />
    </label>
  );
}

export function SynthLabTab({
  bpm,
  rootPc,
  scaleId,
  onRootChange,
  onScaleChange,
  onExportToWalzer,
  onToast,
}: SynthLabTabProps) {
  const [patch, setPatch] = useState<SynthPatch>(() => liveSynth.getPatch());
  const [saving, setSaving] = useState(false);
  const scopeRef = useRef<HTMLCanvasElement | null>(null);

  function updatePatch(partial: Partial<SynthPatch>) {
    setPatch((prev) => {
      const next = { ...prev, ...partial };
      liveSynth.setPatch(next);
      return next;
    });
  }

  function selectEngine(engine: SynthEngineId) {
    const preset = { ...SYNTH_PRESETS[engine] };
    setPatch(preset);
    liveSynth.setPatch(preset);
    liveSynth.noteOn(engine === "kickRumble" ? 36 : 41, 0.85, 0.32);
  }

  // Live Oscilloscope + Spectrum Canvas
  useEffect(() => {
    const canvas = scopeRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const wave = new Uint8Array(128);
    const freq = new Uint8Array(128);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#080a11";
      ctx.fillRect(0, 0, w, h);

      // Subtle center grid
      ctx.strokeStyle = "#1c2233";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const analyser = getLiveSynthAnalyser();
      if (analyser) {
        analyser.getByteFrequencyData(freq);
        analyser.getByteTimeDomainData(wave);

        // Background spectrum bars
        const bars = 40;
        const barW = w / bars;
        for (let i = 0; i < bars; i++) {
          const val = (freq[i] ?? 0) / 255;
          const bh = val * (h * 0.78);
          ctx.fillStyle = "rgba(34, 211, 238, 0.22)";
          ctx.fillRect(i * barW + 1, h - bh, barW - 2, bh);
        }

        // Foreground oscilloscope trace
        ctx.strokeStyle = "#b6ff3b";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < wave.length; i++) {
          const x = (i / (wave.length - 1)) * w;
          const y = ((wave[i] ?? 128) / 255) * h;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "11px monospace";
        ctx.fillText("Play keys below or tap AUDITION to monitor live waveform", 14, h / 2 - 8);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  async function saveToLaunchpad() {
    setSaving(true);
    try {
      const eng = getLaunchpadEngine();
      if (!eng.isReady()) await eng.init();
      const buf = await liveSynth.renderOneShot(patch.engine === "kickRumble" ? 36 : 41);
      const def = eng.registerUserSample(patch.name, buf);
      onToast(`SAVED "${def.name}" TO LAUNCHPAD MY SOUNDS`);
    } catch {
      onToast("FAILED TO RENDER SYNTH SAMPLE");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {/* 4 Distinct Synth Engines */}
      <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ENGINES.map((eng) => {
          const active = patch.engine === eng.id;
          return (
            <button
              key={eng.id}
              type="button"
              onClick={() => selectEngine(eng.id)}
              class={`flex flex-col gap-1 rounded-sm border p-3 text-left transition-colors ${
                active
                  ? "border-primary bg-surface-raised"
                  : "border-outline bg-surface hover:border-outline/80 hover:bg-surface-raised/60"
              }`}
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-label text-xs font-bold uppercase tracking-wider text-on-surface">
                  {eng.label}
                </span>
                <span class="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: eng.accent }} />
              </div>
              <span class="text-[11px] text-on-surface-dim">{eng.tagline}</span>
            </button>
          );
        })}
      </div>

      {/* Scope + Sound Design Matrix */}
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Live Scope & Actions */}
        <section class="flex flex-col justify-between gap-3 rounded-sm border border-outline bg-surface p-3">
          <div class="flex items-center justify-between">
            <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-primary">
              LIVE OSCILLOSCOPE
            </h3>
            <span class="font-mono text-[11px] text-on-surface-dim">{patch.name}</span>
          </div>

          <canvas
            ref={scopeRef}
            width={420}
            height={116}
            class="h-[116px] w-full rounded-sm border border-outline bg-[#080a11]"
          />

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => liveSynth.noteOn(patch.engine === "kickRumble" ? 36 : 41, 0.9, 0.4)}
              class="h-9 flex-1 rounded-sm bg-primary px-3 font-label text-[11px] font-bold uppercase tracking-wider text-[#0a0b10] hover:brightness-110"
            >
              AUDITION
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveToLaunchpad()}
              class="h-9 flex-1 rounded-sm border border-cyan-400/70 bg-cyan-500/15 px-3 font-label text-[11px] font-semibold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {saving ? "SAVING..." : "SAVE TO PADS"}
            </button>
            <button
              type="button"
              onClick={() => {
                const expr = patchToWalzerTrackExpr(patch);
                onExportToWalzer(patch.engine, expr);
              }}
              class="h-9 w-full rounded-sm border border-outline bg-surface-raised px-3 font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              + ADD PATCH TO WALZER CODE
            </button>
          </div>
        </section>

        {/* Oscillator & Filter Column */}
        <section class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-3">
          <div class="flex items-center justify-between">
            <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
              OSCILLATOR & FILTER
            </h3>
            <div class="flex gap-1">
              {(["sawtooth", "square", "triangle", "sine"] as OscillatorType[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => updatePatch({ waveform: w })}
                  class={`rounded-sm px-2 py-0.5 font-mono text-[10px] uppercase ${
                    patch.waveform === w
                      ? "bg-primary text-[#0a0b10] font-bold"
                      : "bg-surface-raised text-on-surface-dim hover:text-on-surface"
                  }`}
                >
                  {w.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <Slider
            label="Filter Cutoff"
            value={patch.cutoff}
            min={90}
            max={8000}
            step={20}
            unit=" Hz"
            onChange={(cutoff) => updatePatch({ cutoff })}
          />
          <Slider
            label="Resonance (Q)"
            value={patch.resonance}
            min={0.5}
            max={19}
            step={0.5}
            onChange={(resonance) => updatePatch({ resonance })}
          />
          <Slider
            label="Filter Env Mod"
            value={patch.envMod}
            min={0}
            max={1}
            step={0.02}
            onChange={(envMod) => updatePatch({ envMod })}
          />

          {/* Engine-specific signature control */}
          {patch.engine === "psyFm" ? (
            <>
              <Slider
                label="FM Mod Ratio"
                value={patch.fmRatio}
                min={0.5}
                max={7}
                step={0.25}
                unit="x"
                onChange={(fmRatio) => updatePatch({ fmRatio })}
              />
              <Slider
                label="FM Squelch Index"
                value={patch.fmIndex}
                min={0}
                max={1200}
                step={20}
                unit=" Hz"
                onChange={(fmIndex) => updatePatch({ fmIndex })}
              />
            </>
          ) : patch.engine === "supersaw" ? (
            <Slider
              label="5-Voice Detune"
              value={patch.detune}
              min={0}
              max={45}
              step={1}
              unit=" ct"
              onChange={(detune) => updatePatch({ detune })}
            />
          ) : patch.engine === "kickRumble" ? (
            <Slider
              label="Kick Pitch Sweep"
              value={patch.kickSweep}
              min={120}
              max={900}
              step={10}
              unit=" Hz"
              onChange={(kickSweep) => updatePatch({ kickSweep })}
            />
          ) : (
            <Slider
              label="Diode Acid Drive"
              value={patch.drive}
              min={0}
              max={1}
              step={0.02}
              onChange={(drive) => updatePatch({ drive })}
            />
          )}
        </section>

        {/* Envelope & Club FX Column */}
        <section class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-3">
          <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
            AMP ENVELOPE & CLUB FX
          </h3>
          <div class="grid grid-cols-2 gap-3">
            <Slider
              label="Attack"
              value={patch.attack}
              min={0.002}
              max={0.4}
              step={0.005}
              unit="s"
              onChange={(attack) => updatePatch({ attack })}
            />
            <Slider
              label="Decay"
              value={patch.decay}
              min={0.05}
              max={1.2}
              step={0.02}
              unit="s"
              onChange={(decay) => updatePatch({ decay })}
            />
            <Slider
              label="Sustain"
              value={patch.sustain}
              min={0}
              max={1}
              step={0.02}
              onChange={(sustain) => updatePatch({ sustain })}
            />
            <Slider
              label="Release"
              value={patch.release}
              min={0.03}
              max={1.4}
              step={0.02}
              unit="s"
              onChange={(release) => updatePatch({ release })}
            />
          </div>

          <div class="mt-1 border-t border-outline/60 pt-2.5 flex flex-col gap-2.5">
            {patch.engine !== "acid303" ? (
              <Slider
                label="Analog Drive"
                value={patch.drive}
                min={0}
                max={1}
                step={0.02}
                onChange={(drive) => updatePatch({ drive })}
              />
            ) : null}
            <Slider
              label="Dub Delay Send"
              value={patch.delayMix}
              min={0}
              max={0.75}
              step={0.02}
              onChange={(delayMix) => updatePatch({ delayMix })}
            />
            <Slider
              label="Warehouse Reverb"
              value={patch.reverbMix}
              min={0}
              max={0.8}
              step={0.02}
              onChange={(reverbMix) => updatePatch({ reverbMix })}
            />
          </div>
        </section>
      </div>

      {/* Anchored Pro 2-Octave Keyboard */}
      <ProKeyboard
        bpm={bpm}
        rootPc={rootPc}
        scaleId={scaleId}
        onRootChange={onRootChange}
        onScaleChange={onScaleChange}
      />
    </div>
  );
}
