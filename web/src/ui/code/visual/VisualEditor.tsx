import type { DrumsModel, MonoModel, Pad, VisualModel } from "../../../state/types";
import { dice } from "../../../engine/visual/random";
import { putNote, recordNote, removeNote } from "../../../engine/visual/edit";
import { toCode } from "../../../engine/visual/toCode";
import type { Studio } from "../../studio/useStudio";
import type { VisualPadApi } from "./useVisualPad";
import { DrumGrid } from "./DrumGrid";
import { Keyboard } from "./Keyboard";
import { PianoRoll } from "./PianoRoll";
import { TuningBar } from "./TuningBar";
import { VisualSidePanel } from "./VisualSidePanel";
import { useState } from "preact/hooks";

function noteCovers(model: MonoModel, step: number, degree: number): boolean {
  return model.notes.some(
    (note) => note.degree === degree && step >= note.step && step < note.step + note.len,
  );
}

export function VisualEditor({
  pad,
  api,
  studio,
  onSwitchToCode,
}: {
  pad: Pad;
  api: VisualPadApi;
  studio: Studio;
  onSwitchToCode: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const model = api.model;
  const color = `var(--color-group-${pad.group})`;
  const locked = pad.locked;

  function change(next: VisualModel, at = pad.quantize) {
    if (locked) {
      studio.flash("PAD LOCKED — UNLOCK IT IN CODE");
      return;
    }
    api.applyModel(next, at);
  }

  function audition(degree: number, midi: number) {
    studio.audition(model as MonoModel, degree, midi);
  }

  function handleKey(degree: number | null, midi: number) {
    if (locked) {
      studio.flash("PAD LOCKED — UNLOCK IT IN CODE");
      return;
    }
    const mono = model as MonoModel;
    audition(degree ?? 0, midi);
    if (!recording || degree === null) return;
    const result = recordNote(mono, degree, api.recMode, api.cursor, studio.clock.pos);
    api.setCursor(result.cursor);
    api.applyModel(result.model, pad.quantize);
  }

  function handleRollToggle(step: number, degree: number) {
    if (locked) return;
    const mono = model as MonoModel;
    const next = noteCovers(mono, step, degree)
      ? removeNote(mono, mono.notes.find((note) => step >= note.step && step < note.step + note.len && note.degree === degree)?.step ?? step)
      : putNote(mono, step, degree, 1);
    if (!noteCovers(mono, step, degree)) studio.audition(mono, degree, undefined);
    api.applyModel(next, pad.quantize);
  }

  return (
    <div class="flex min-h-0 min-w-0 flex-1 gap-3">
      <section class="flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-md border border-outline bg-surface p-3">
        <div class="flex shrink-0 items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="h-2 w-2 rounded-full" style={`background:${color}`} />
            <span class="font-label text-[12px] uppercase tracking-wider text-on-surface">
              {model.type === "drums" ? "DRUM SEQUENCER" : "BASS / LEAD"}
            </span>
            <span class="font-label text-[10px] uppercase text-on-surface-dim">
              {model.steps} STEPS • {api.recMode === "step" ? "STEP MODE" : "LIVE MODE"}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-code text-[10px] text-on-surface-dim">
              {api.latencyMs === null ? "APPLY —" : `APPLY ${Math.round(api.latencyMs)}ms`}
            </span>
            <button
              type="button"
              class="h-7 rounded-sm border border-outline bg-surface-raised px-2 font-label text-[10px] uppercase text-on-surface-dim hover:border-primary hover:text-primary"
              onClick={onSwitchToCode}
            >
              EDIT AS CODE
            </button>
          </div>
        </div>

        {model.type === "mono" ? (
          <>
            <TuningBar
              model={model}
              scaleLock={api.scaleLock}
              onChange={(next) => change(next)}
              onLockChange={api.setScaleLock}
            />
            <PianoRoll model={model} color={color} onToggle={handleRollToggle} />
            <div class="flex shrink-0 items-stretch gap-2">
              <div class="flex flex-col gap-1">
                <button
                  type="button"
                  aria-label="Octave down"
                  class="h-9 w-8 rounded-sm border border-outline bg-background font-code text-on-surface"
                  onClick={() => change({ ...model, octave: Math.max(0, model.octave - 1) })}
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="Octave up"
                  class="h-9 w-8 rounded-sm border border-outline bg-background font-code text-on-surface"
                  onClick={() => change({ ...model, octave: Math.min(7, model.octave + 1) })}
                >
                  ›
                </button>
              </div>
              <Keyboard model={model} scaleLock={api.scaleLock} color={color} onKey={handleKey} />
              <div class="flex w-20 shrink-0 flex-col gap-1">
                <button
                  type="button"
                  aria-pressed={recording}
                  class={`h-10 rounded-sm font-label text-[11px] font-bold uppercase ${
                    recording ? "bg-danger text-white" : "border border-outline bg-surface-raised text-on-surface-dim"
                  }`}
                  onClick={() => setRecording((value) => !value)}
                >
                  REC
                </button>
                <div class="grid grid-cols-2 gap-0.5 rounded-sm border border-outline bg-background p-0.5">
                  <button
                    type="button"
                    aria-pressed={api.recMode === "step"}
                    class={`rounded-sm py-1 font-label text-[10px] ${api.recMode === "step" ? "bg-surface-raised text-primary" : "text-on-surface-dim"}`}
                    onClick={() => api.setRecMode("step")}
                  >
                    STP
                  </button>
                  <button
                    type="button"
                    aria-pressed={api.recMode === "live"}
                    class={`rounded-sm py-1 font-label text-[10px] ${api.recMode === "live" ? "bg-surface-raised text-primary" : "text-on-surface-dim"}`}
                    onClick={() => api.setRecMode("live")}
                  >
                    LIV
                  </button>
                </div>
                <span class="text-center font-code text-[10px] tabular-nums text-on-surface-dim">
                  {String(api.cursor + 1).padStart(2, "0")}/{model.steps}
                </span>
              </div>
            </div>
          </>
        ) : (
          <DrumGrid
            model={model}
            color={color}
            onChange={(next: DrumsModel) => change(next)}
          />
        )}

        <div class="flex shrink-0 items-start gap-2 rounded-sm border border-outline bg-surface-raised px-2 py-1.5">
          <pre class="max-h-16 min-w-0 flex-1 overflow-hidden whitespace-pre-wrap break-all font-code text-[11px] leading-4 text-on-surface-dim">
            {toCode(model)}
          </pre>
          <span class="shrink-0 font-code text-[10px] text-primary">{Math.round(api.latencyMs ?? 0)}ms</span>
        </div>

      </section>

      <VisualSidePanel
        pad={pad}
        model={model}
        studio={studio}
        onChange={change}
        onDice={() => change(dice(model))}
        onUndo={api.undo}
        onRedo={api.redo}
        canUndo={api.history.past.length > 0}
        canRedo={api.history.future.length > 0}
      />
    </div>
  );
}
