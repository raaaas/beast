import { useEffect, useRef } from "preact/hooks";
import { midiToNoteName } from "../../synth/liveSynth";
import type {
  GsEnvelope,
  GsLfo,
  GsOscType,
  GsOscillator,
  GsSong,
  GsSynth,
  GsSynthFilter,
} from "../../daw/types";

interface SynthPanelProps {
  song: GsSong;
  synth: GsSynth;
  onUpdateMeta: (patch: Partial<Pick<GsSynth, "name" | "dest">>) => void;
  onAddOscillator: () => void;
  onUpdateOscillator: (oscId: string, patch: Partial<Omit<GsOscillator, "id">>) => void;
  onRemoveOscillator: (oscId: string) => void;
  onUpdateEnv: (patch: Partial<GsEnvelope>) => void;
  onUpdateFilter: (patch: Partial<GsSynthFilter>) => void;
  onUpdateLfo: (patch: Partial<GsLfo>) => void;
  onAuditionMidi: (midi: number) => void;
}

const OSC_TYPES: GsOscType[] = ["sine", "triangle", "sawtooth", "square"];
const AUDITION_NOTES = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 72];

function sampleOsc(type: GsOscType, phase: number): number {
  const p = ((phase % 1) + 1) % 1;
  if (type === "sine") return Math.sin(p * Math.PI * 2);
  if (type === "square") return p < 0.5 ? 1 : -1;
  if (type === "sawtooth") return 2 * p - 1;
  return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
}

function SynthWavePreview({ synth }: { synth: GsSynth }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Center line
    ctx.strokeStyle = "#2A2E3D";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Composite oscillator waveform across 2 cycles
    ctx.strokeStyle = synth.color || "#22E4FF";
    ctx.lineWidth = 2;
    ctx.beginPath();

    const oscs = synth.oscillators;
    const norm = Math.max(1, oscs.reduce((acc, o) => acc + o.gain, 0));

    for (let x = 0; x < w; x++) {
      const t = (x / w) * 2;
      let sum = 0;
      for (const osc of oscs) {
        const ratio = Math.pow(2, (osc.detune + osc.fine / 100) / 12);
        sum += sampleOsc(osc.type, t * ratio) * osc.gain;
      }
      const val = Math.max(-1, Math.min(1, sum / norm));
      const y = h / 2 - val * (h * 0.38);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [synth]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={72}
      data-testid="synth-wave-canvas"
      class="h-[72px] w-full rounded border border-outline bg-background"
    />
  );
}

function AdsrCurve({ env, color }: { env: GsEnvelope; color: string }) {
  const total = Math.max(0.2, env.attack + env.decay + 0.4 + env.release);
  const ax = 8 + (env.attack / total) * 184;
  const dx = ax + (env.decay / total) * 184;
  const sx = dx + (0.4 / total) * 184;
  const rx = Math.min(196, sx + (env.release / total) * 184);
  const sy = 56 - env.sustain * 46;
  const d = `M 8 56 L ${ax} 10 L ${dx} ${sy} L ${sx} ${sy} L ${rx} 56`;

  return (
    <svg viewBox="0 0 204 64" class="h-16 w-full rounded border border-outline bg-background" aria-hidden="true">
      <path d={`${d} Z`} fill={color} opacity={0.14} />
      <path d={d} fill="none" stroke={color} stroke-width="2" stroke-linejoin="round" />
    </svg>
  );
}

export function SynthPanel({
  song,
  synth,
  onUpdateMeta,
  onAddOscillator,
  onUpdateOscillator,
  onRemoveOscillator,
  onUpdateEnv,
  onUpdateFilter,
  onUpdateLfo,
  onAuditionMidi,
}: SynthPanelProps) {
  const channels = Object.values(song.channels);

  return (
    <section
      aria-label="GridSound Multi-Oscillator Synthesizer"
      data-testid="daw-synth-panel"
      class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background p-3"
    >
      {/* Synth Header */}
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-outline bg-surface px-3 py-2.5">
        <div class="flex flex-wrap items-center gap-3">
          <span
            class="h-3.5 w-3.5 shrink-0 rounded-sm"
            style={{ backgroundColor: synth.color }}
          />
          <input
            type="text"
            aria-label="Synth name"
            value={synth.name}
            onInput={(e) => onUpdateMeta({ name: (e.target as HTMLInputElement).value })}
            class="w-48 rounded border border-outline bg-surface-raised px-2.5 py-1 font-label text-xs font-semibold text-on-surface"
          />
          <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
            <span>Output Bus</span>
            <select
              aria-label="Synth output channel"
              value={synth.dest}
              onChange={(e) => onUpdateMeta({ dest: (e.target as HTMLSelectElement).value })}
              class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div class="flex items-center gap-2">
          <span class="font-mono text-xs text-on-surface-dim tabular-nums">
            {synth.oscillators.length}/4 Oscillators
          </span>
          <button
            type="button"
            disabled={synth.oscillators.length >= 4}
            onClick={onAddOscillator}
            aria-label="Add oscillator"
            class="rounded border border-primary bg-primary px-3 py-1 font-label text-xs font-semibold text-[#0A0B10] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            + Oscillator
          </button>
        </div>
      </div>

      {/* Main Grid: Oscillators Left, Filter / ADSR / LFO Right */}
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-[1.2fr_1fr]">
        {/* Oscillator Stack */}
        <div class="flex flex-col gap-2.5 rounded-sm border border-outline bg-surface p-3">
          <div class="flex items-center justify-between">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Oscillators & Composite Waveform
            </h3>
            <span class="font-mono text-xs text-on-surface-dim">gswaSynth Stack</span>
          </div>

          <SynthWavePreview synth={synth} />

          <div class="flex flex-col gap-2">
            {synth.oscillators.map((osc, index) => (
              <div
                key={osc.id}
                class="flex flex-col gap-2 rounded border border-outline bg-surface-raised p-2.5"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-label text-xs font-semibold text-on-surface">
                    OSC {index + 1}
                  </span>
                  <div class="flex items-center gap-1" role="group" aria-label={`OSC ${index + 1} waveform`}>
                    {OSC_TYPES.map((w) => (
                      <button
                        key={w}
                        type="button"
                        aria-pressed={osc.type === w}
                        onClick={() => onUpdateOscillator(osc.id, { type: w })}
                        class={`rounded border px-2 py-0.5 font-mono text-xs capitalize ${
                          osc.type === w
                            ? "border-primary bg-primary text-[#0A0B10] font-semibold"
                            : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
                        }`}
                      >
                        {w.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                  {synth.oscillators.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Remove OSC ${index + 1}`}
                      onClick={() => onRemoveOscillator(osc.id)}
                      class="rounded border border-outline px-2 py-0.5 font-label text-xs text-on-surface-dim hover:border-danger hover:text-danger"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>

                <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                    <span class="flex justify-between">
                      <span>Semi</span>
                      <span class="tabular-nums text-on-surface">{osc.detune > 0 ? `+${osc.detune}` : osc.detune}</span>
                    </span>
                    <input
                      type="range"
                      min="-24"
                      max="24"
                      step="1"
                      value={osc.detune}
                      aria-label={`OSC ${index + 1} semitone detune`}
                      onInput={(e) =>
                        onUpdateOscillator(osc.id, { detune: Number((e.target as HTMLInputElement).value) })
                      }
                      class="w-full accent-[var(--color-primary)]"
                    />
                  </label>

                  <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                    <span class="flex justify-between">
                      <span>Fine</span>
                      <span class="tabular-nums text-on-surface">{osc.fine}c</span>
                    </span>
                    <input
                      type="range"
                      min="-50"
                      max="50"
                      step="1"
                      value={osc.fine}
                      aria-label={`OSC ${index + 1} fine detune`}
                      onInput={(e) =>
                        onUpdateOscillator(osc.id, { fine: Number((e.target as HTMLInputElement).value) })
                      }
                      class="w-full accent-[var(--color-primary)]"
                    />
                  </label>

                  <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                    <span class="flex justify-between">
                      <span>Pan</span>
                      <span class="tabular-nums text-on-surface">{osc.pan.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min="-100"
                      max="100"
                      step="5"
                      value={Math.round(osc.pan * 100)}
                      aria-label={`OSC ${index + 1} stereo pan`}
                      onInput={(e) =>
                        onUpdateOscillator(osc.id, { pan: Number((e.target as HTMLInputElement).value) / 100 })
                      }
                      class="w-full accent-[var(--color-primary)]"
                    />
                  </label>

                  <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                    <span class="flex justify-between">
                      <span>Gain</span>
                      <span class="tabular-nums text-on-surface">{Math.round(osc.gain * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={Math.round(osc.gain * 100)}
                      aria-label={`OSC ${index + 1} gain`}
                      onInput={(e) =>
                        onUpdateOscillator(osc.id, { gain: Number((e.target as HTMLInputElement).value) / 100 })
                      }
                      class="w-full accent-[var(--color-primary)]"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: ADSR, Filter, LFO */}
        <div class="flex flex-col gap-3">
          {/* ADSR Envelope */}
          <div class="flex flex-col gap-2 rounded-sm border border-outline bg-surface p-3">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Amplitude Envelope (ADSR)
            </h3>
            <AdsrCurve env={synth.env} color={synth.color} />
            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Atk</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.env.attack * 1000)}ms</span>
                </span>
                <input
                  type="range"
                  min="2"
                  max="1000"
                  value={Math.round(synth.env.attack * 1000)}
                  aria-label="Envelope attack"
                  onInput={(e) =>
                    onUpdateEnv({ attack: Number((e.target as HTMLInputElement).value) / 1000 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Dec</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.env.decay * 1000)}ms</span>
                </span>
                <input
                  type="range"
                  min="15"
                  max="1500"
                  value={Math.round(synth.env.decay * 1000)}
                  aria-label="Envelope decay"
                  onInput={(e) =>
                    onUpdateEnv({ decay: Number((e.target as HTMLInputElement).value) / 1000 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Sus</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.env.sustain * 100)}%</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(synth.env.sustain * 100)}
                  aria-label="Envelope sustain"
                  onInput={(e) =>
                    onUpdateEnv({ sustain: Number((e.target as HTMLInputElement).value) / 100 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Rel</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.env.release * 1000)}ms</span>
                </span>
                <input
                  type="range"
                  min="20"
                  max="2000"
                  value={Math.round(synth.env.release * 1000)}
                  aria-label="Envelope release"
                  onInput={(e) =>
                    onUpdateEnv({ release: Number((e.target as HTMLInputElement).value) / 1000 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>
            </div>
          </div>

          {/* Filter & LFO */}
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="flex flex-col gap-2 rounded-sm border border-outline bg-surface p-3">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Resonant Filter
              </h3>
              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Cutoff</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.filter.cutoff)} Hz</span>
                </span>
                <input
                  type="range"
                  min="100"
                  max="12000"
                  step="20"
                  value={Math.round(synth.filter.cutoff)}
                  aria-label="Filter cutoff frequency"
                  onInput={(e) =>
                    onUpdateFilter({ cutoff: Number((e.target as HTMLInputElement).value) })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Resonance (Q)</span>
                  <span class="tabular-nums text-on-surface">{synth.filter.resonance.toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min="5"
                  max="180"
                  value={Math.round(synth.filter.resonance * 10)}
                  aria-label="Filter resonance"
                  onInput={(e) =>
                    onUpdateFilter({ resonance: Number((e.target as HTMLInputElement).value) / 10 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Env Mod</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.filter.envMod * 100)}%</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(synth.filter.envMod * 100)}
                  aria-label="Filter envelope modulation"
                  onInput={(e) =>
                    onUpdateFilter({ envMod: Number((e.target as HTMLInputElement).value) / 100 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>
            </div>

            <div class="flex flex-col gap-2 rounded-sm border border-outline bg-surface p-3">
              <div class="flex items-center justify-between">
                <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                  LFO Modulator
                </h3>
                <button
                  type="button"
                  role="switch"
                  aria-checked={synth.lfo.toggle}
                  aria-label="Toggle synth LFO"
                  onClick={() => onUpdateLfo({ toggle: !synth.lfo.toggle })}
                  class={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                    synth.lfo.toggle
                      ? "border-primary bg-primary text-[#0A0B10]"
                      : "border-outline bg-surface-raised text-on-surface-dim"
                  }`}
                >
                  {synth.lfo.toggle ? "ON" : "OFF"}
                </button>
              </div>

              <label class="flex items-center justify-between gap-2 font-mono text-xs text-on-surface-dim">
                <span>Target</span>
                <select
                  aria-label="LFO target"
                  value={synth.lfo.target}
                  onChange={(e) =>
                    onUpdateLfo({ target: (e.target as HTMLSelectElement).value as GsLfo["target"] })
                  }
                  class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
                >
                  <option value="cutoff">Filter Cutoff</option>
                  <option value="pitch">Osc Pitch</option>
                  <option value="gain">Amp Tremolo</option>
                </select>
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Rate</span>
                  <span class="tabular-nums text-on-surface">{synth.lfo.rate.toFixed(1)} Hz</span>
                </span>
                <input
                  type="range"
                  min="1"
                  max="120"
                  value={Math.round(synth.lfo.rate * 10)}
                  aria-label="LFO rate"
                  onInput={(e) =>
                    onUpdateLfo({ rate: Number((e.target as HTMLInputElement).value) / 10 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>

              <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                <span class="flex justify-between">
                  <span>Depth</span>
                  <span class="tabular-nums text-on-surface">{Math.round(synth.lfo.amp * 100)}%</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(synth.lfo.amp * 100)}
                  aria-label="LFO depth"
                  onInput={(e) =>
                    onUpdateLfo({ amp: Number((e.target as HTMLInputElement).value) / 100 })
                  }
                  class="w-full accent-[var(--color-primary)]"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Audition Strip */}
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-outline bg-surface px-3 py-2">
        <span class="font-label text-xs uppercase tracking-wider text-on-surface-dim">
          Audition {synth.name}
        </span>
        <div class="flex flex-wrap items-center gap-1">
          {AUDITION_NOTES.map((midi) => {
            const label = midiToNoteName(midi).toUpperCase();
            return (
              <button
                key={midi}
                type="button"
                aria-label={`Play ${label} on ${synth.name}`}
                onClick={() => onAuditionMidi(midi)}
                class="h-9 min-w-[40px] rounded border border-outline bg-surface-raised px-2 font-mono text-xs font-semibold text-on-surface hover:border-primary hover:text-primary active:scale-[0.97]"
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
