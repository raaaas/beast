import type { MonoModel } from "../../../state/types";
import { degreeToMidi, midiToNoteName, scaleDef } from "../../../engine/visual/scale";

function noteAt(model: MonoModel, step: number, degree: number) {
  return model.notes.find(
    (note) => note.degree === degree && step >= note.step && step < note.step + note.len,
  );
}

export function PianoRoll({
  model,
  color,
  onToggle,
}: {
  model: MonoModel;
  color: string;
  onToggle: (step: number, degree: number) => void;
}) {
  const rowCount = Math.min(14, scaleDef(model.scale).intervals.length * 2);
  const rows = Array.from({ length: rowCount }, (_, index) => rowCount - 1 - index);
  const columns = `38px repeat(${model.steps}, minmax(0, 1fr))`;

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto rounded-sm border border-outline bg-background p-1.5">
      {rows.map((degree) => (
        <div key={degree} class="grid min-h-[18px] flex-1 items-stretch gap-0.5" style={`grid-template-columns:${columns}`}>
          <span class="flex items-center truncate font-code text-[12px] text-on-surface-dim">
            {midiToNoteName(degreeToMidi(model, degree))}
          </span>
          {Array.from({ length: model.steps }, (_, step) => {
            const note = noteAt(model, step, degree);
            const isStart = note?.step === step;
            return (
              <button
                key={step}
                type="button"
                aria-label={`Step ${step + 1} ${midiToNoteName(degreeToMidi(model, degree))}`}
                class={`min-w-0 rounded-sm border ${
                  note
                    ? isStart
                      ? "border-current"
                      : "border-transparent opacity-50"
                    : "border-outline/40 bg-surface-raised/60"
                }`}
                style={note ? `background:${color}` : undefined}
                onClick={() => onToggle(step, degree)}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
