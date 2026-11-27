import type { DrumsModel, MonoModel, Pad, Quantize, VisualModel } from "../../../state/types";
import type { Studio } from "../../studio/useStudio";
import { DRUM_PRESETS, MONO_PRESETS, cloneModel } from "../../../engine/visual/presets";
import { resize } from "../../../engine/visual/edit";
import { Knob } from "../../mixer/Knob";

function PresetRow({
  names,
  onPick,
}: {
  names: readonly string[];
  onPick: (name: string) => void;
}) {
  return (
    <div class="grid grid-cols-2 gap-1.5">
      {names.map((name) => (
        <button
          key={name}
          type="button"
          class="min-h-[32px] rounded-sm border border-outline bg-surface-raised px-1 font-label text-[10px] uppercase text-on-surface-dim hover:border-primary hover:text-primary"
          onClick={() => onPick(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function VisualSidePanel({
  pad,
  model,
  studio,
  onChange,
  onDice,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  pad: Pad;
  model: VisualModel;
  studio: Studio;
  onChange: (next: VisualModel, at?: Quantize) => void;
  onDice: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const locked = pad.locked;
  const at = pad.quantize;

  return (
    <aside class="flex min-h-0 w-[240px] shrink-0 flex-col gap-2.5 overflow-y-auto rounded-md border border-outline bg-surface p-3">
      <div class="flex items-center justify-between border-b border-outline pb-1.5">
        <span class="font-label text-label uppercase tracking-wider text-on-surface">
          {model.type === "drums" ? "GROOVE" : "SYNTH"}
        </span>
        <span class="font-label text-[11px] uppercase" style={`color:var(--color-group-${pad.group})`}>
          {pad.label}
        </span>
      </div>

      <div class="grid grid-cols-2 gap-1">
        <button
          type="button"
          disabled={!canUndo || locked}
          class="h-8 rounded-sm border border-outline bg-surface-raised font-label text-[10px] uppercase text-on-surface disabled:opacity-40"
          onClick={onUndo}
        >
          UNDO
        </button>
        <button
          type="button"
          disabled={!canRedo || locked}
          class="h-8 rounded-sm border border-outline bg-surface-raised font-label text-[10px] uppercase text-on-surface disabled:opacity-40"
          onClick={onRedo}
        >
          REDO
        </button>
      </div>
      <button
        type="button"
        disabled={locked}
        class="h-8 rounded-sm border border-outline bg-surface-raised font-label text-[10px] uppercase text-on-surface-dim hover:border-primary hover:text-primary disabled:opacity-40"
        onClick={onDice}
      >
        DICE
      </button>

      <div class={locked ? "pointer-events-none opacity-40" : ""}>
        {model.type === "mono" ? (
          <MonoControls model={model} at={at} onChange={onChange} />
        ) : (
          <DrumControls model={model} at={at} onChange={onChange} />
        )}
      </div>

      <div class="mt-auto flex flex-col gap-1.5 border-t border-outline pt-2">
        <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">PAD</span>
        <input
          type="text"
          value={pad.label}
          maxLength={10}
          disabled={locked}
          aria-label="Pad label"
          class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-label text-[11px] uppercase text-on-surface disabled:opacity-50"
          onInput={(event) => studio.updatePad(pad.id, { label: event.currentTarget.value })}
        />
        <button
          type="button"
          aria-pressed={pad.locked}
          class={`h-8 rounded-sm border font-label text-[10px] uppercase ${
            pad.locked ? "border-warning bg-warning text-background" : "border-outline bg-surface-raised text-on-surface-dim"
          }`}
          onClick={() => studio.updatePad(pad.id, { locked: !pad.locked })}
        >
          {pad.locked ? "UNLOCK PAD" : "LOCK PAD"}
        </button>
      </div>
    </aside>
  );
}

function MonoControls({
  model,
  at,
  onChange,
}: {
  model: MonoModel;
  at: Quantize;
  onChange: (next: VisualModel, at?: Quantize) => void;
}) {
  const synth = model.synth;
  const patch = (value: Partial<MonoModel["synth"]>, dragging = false) =>
    onChange({ ...model, synth: { ...synth, ...value } }, dragging ? "now" : at);

  return (
    <>
      <div class="grid grid-cols-3 gap-1">
        {(["sawtooth", "square", "triangle"] as const).map((wave) => (
          <button
            key={wave}
            type="button"
            aria-pressed={synth.wave === wave}
            class={`h-8 rounded-sm border font-label text-[10px] uppercase ${
              synth.wave === wave ? "border-primary bg-primary/15 text-primary" : "border-outline bg-surface-raised text-on-surface-dim"
            }`}
            onClick={() => patch({ wave })}
          >
            {wave === "sawtooth" ? "SAW" : wave === "square" ? "SQR" : "TRI"}
          </button>
        ))}
      </div>
      <div class="grid grid-cols-3 gap-1">
        <Knob label="CUTOFF" value={synth.cutoff} min={200} max={8000} log size={44}
          readout={synth.cutoff >= 1000 ? `${(synth.cutoff / 1000).toFixed(1)}k` : `${Math.round(synth.cutoff)}`}
          onChange={(value, dragging) => patch({ cutoff: value }, dragging)} />
        <Knob label="RESO" value={synth.resonance} min={1} max={20} size={44}
          readout={`${Math.round(synth.resonance)}`}
          onChange={(value, dragging) => patch({ resonance: value }, dragging)} />
        <Knob label="ENV" value={synth.envMod} min={0} max={1} step={0.01} size={44}
          readout={`${Math.round(synth.envMod * 100)}%`}
          onChange={(value, dragging) => patch({ envMod: value }, dragging)} />
        <Knob label="DECAY" value={synth.decay} min={0.03} max={1} step={0.01} size={44}
          readout={`${Math.round(synth.decay * 1000)}ms`}
          onChange={(value, dragging) => patch({ decay: value }, dragging)} />
        <Knob label="DIST" value={synth.distort} min={0} max={0.8} step={0.01} size={44}
          readout={`${Math.round(synth.distort * 100)}%`}
          onChange={(value, dragging) => patch({ distort: value }, dragging)} />
        <Knob label="GAIN" value={synth.gain} min={0} max={1} step={0.01} size={44}
          readout={synth.gain.toFixed(2)}
          onChange={(value, dragging) => patch({ gain: value }, dragging)} />
      </div>

      <div class="rounded-sm border border-outline bg-surface-raised p-2">
        <div class="mb-1 flex items-center justify-between">
          <span class="font-label text-[10px] uppercase text-on-surface">LFO → CUTOFF</span>
          <button
            type="button"
            aria-pressed={Boolean(synth.lfo)}
            class="rounded-sm border border-outline px-1.5 font-label text-[10px] uppercase text-on-surface-dim"
            onClick={() =>
              patch(
                synth.lfo
                  ? { lfo: undefined }
                  : { lfo: { target: "cutoff", shape: "sine", rate: 1, depth: 0.3 } },
              )
            }
          >
            {synth.lfo ? "ON" : "OFF"}
          </button>
        </div>
        {synth.lfo ? (
          <>
            <div class="grid grid-cols-3 gap-1">
              {(["sine", "saw", "square"] as const).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  aria-pressed={synth.lfo?.shape === shape}
                  class={`h-7 rounded-sm border font-label text-[10px] uppercase ${
                    synth.lfo?.shape === shape ? "border-primary text-primary" : "border-outline text-on-surface-dim"
                  }`}
                  onClick={() => patch({ lfo: { ...synth.lfo!, shape } })}
                >
                  {shape === "sine" ? "SIN" : shape === "saw" ? "SAW" : "SQR"}
                </button>
              ))}
            </div>
            <div class="mt-1 grid grid-cols-2 gap-1">
              <Knob label="RATE" value={synth.lfo.rate} min={0.1} max={8} step={0.1} size={40}
                readout={`${synth.lfo.rate.toFixed(1)}`}
                onChange={(value, dragging) => patch({ lfo: { ...synth.lfo!, rate: value } }, dragging)} />
              <Knob label="DEPTH" value={synth.lfo.depth} min={0} max={1} step={0.01} size={40}
                readout={`${Math.round(synth.lfo.depth * 100)}%`}
                onChange={(value, dragging) => patch({ lfo: { ...synth.lfo!, depth: value } }, dragging)} />
            </div>
          </>
        ) : null}
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="font-label text-[10px] uppercase text-on-surface-dim">PRESETS</span>
        <PresetRow names={Object.keys(MONO_PRESETS)} onPick={(name) => onChange(cloneModel(MONO_PRESETS[name]!), at)} />
      </div>
    </>
  );
}

function DrumControls({
  model,
  at,
  onChange,
}: {
  model: DrumsModel;
  at: Quantize;
  onChange: (next: VisualModel, at?: Quantize) => void;
}) {
  return (
    <>
      <div class="grid grid-cols-2 gap-1">
        {([16, 32] as const).map((steps) => (
          <button
            key={steps}
            type="button"
            aria-pressed={model.steps === steps}
            class={`h-8 rounded-sm border font-label text-[10px] uppercase ${
              model.steps === steps ? "border-primary text-primary" : "border-outline text-on-surface-dim"
            }`}
            onClick={() => onChange(resize(model, steps), at)}
          >
            {steps} STEPS
          </button>
        ))}
      </div>
      <div class="flex justify-center rounded-sm border border-outline bg-surface-raised p-2">
        <Knob label="SWING" value={model.swing} min={0} max={0.9} step={0.01} size={56}
          readout={`${Math.round(model.swing * 100)}%`}
          color={`var(--color-group-drums)`}
          onChange={(value, dragging) => onChange({ ...model, swing: value }, dragging ? "now" : at)} />
      </div>
      <div class="flex flex-col gap-1.5">
        <span class="font-label text-[10px] uppercase text-on-surface-dim">DRUM PRESETS</span>
        <PresetRow names={Object.keys(DRUM_PRESETS)} onPick={(name) => onChange(cloneModel(DRUM_PRESETS[name]!), at)} />
      </div>
    </>
  );
}
