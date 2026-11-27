import type { MonoModel } from "../../../state/types";
import { ROOTS, SCALES } from "../../../engine/visual/scale";

export function TuningBar({
  model,
  scaleLock,
  onChange,
  onLockChange,
}: {
  model: MonoModel;
  scaleLock: boolean;
  onChange: (next: MonoModel) => void;
  onLockChange: (locked: boolean) => void;
}) {
  return (
    <div class="flex flex-wrap items-center gap-1.5 rounded-sm border border-outline bg-surface-raised p-2">
      <div class="flex flex-wrap items-center gap-0.5">
        {ROOTS.map((root) => (
          <button
            key={root}
            type="button"
            aria-label={`Root ${root}`}
            aria-pressed={model.root === root}
            class={`h-7 w-7 rounded-sm font-label text-[12px] ${
              model.root === root
                ? "bg-primary font-bold text-background"
                : "bg-background text-on-surface-dim hover:text-on-surface"
            }`}
            onClick={() => onChange({ ...model, root })}
          >
            {root}
          </button>
        ))}
      </div>

      <select
        aria-label="Scale"
        value={model.scale}
        class="h-7 rounded-sm border border-outline bg-background px-1 font-label text-[12px] uppercase text-on-surface"
        onChange={(event) => onChange({ ...model, scale: event.currentTarget.value })}
      >
        {SCALES.map((scale) => (
          <option key={scale.name} value={scale.name}>
            {scale.label}
          </option>
        ))}
      </select>

      <Stepper
        label="OCT"
        value={model.octave}
        min={0}
        max={7}
        onChange={(octave) => onChange({ ...model, octave })}
      />
      <Stepper
        label="TRN"
        value={model.transpose}
        min={-12}
        max={12}
        onChange={(transpose) => onChange({ ...model, transpose })}
      />
      <Stepper
        label="DET"
        value={model.detuneCents}
        min={-50}
        max={50}
        step={5}
        suffix="c"
        onChange={(detuneCents) => onChange({ ...model, detuneCents })}
      />

      <button
        type="button"
        aria-label="A4 reference"
        class="h-7 rounded-sm border border-outline bg-background px-2 font-code text-[12px] text-on-surface"
        onClick={() => onChange({ ...model, a4: model.a4 === 440 ? 432 : 440 })}
      >
        {model.a4}Hz
      </button>

      <button
        type="button"
        aria-pressed={scaleLock}
        class={`h-7 rounded-sm border px-2 font-label text-[12px] uppercase ${
          scaleLock ? "border-primary bg-primary/20 text-primary" : "border-outline bg-background text-on-surface-dim"
        }`}
        onClick={() => onLockChange(!scaleLock)}
      >
        LOCK
      </button>
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const change = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)));
  return (
    <div class="flex h-7 items-center gap-0.5 rounded-sm border border-outline bg-background px-1">
      <span class="font-label text-[12px] text-on-surface-dim">{label}</span>
      <button
        type="button"
        aria-label={`${label} decrease`}
        class="px-1 font-code text-[13px] text-on-surface"
        onClick={() => change(-step)}
      >
        -
      </button>
      <span class="min-w-[30px] text-center font-code text-[12px] tabular-nums text-on-surface">
        {value}
        {suffix}
      </span>
      <button
        type="button"
        aria-label={`${label} increase`}
        class="px-1 font-code text-[13px] text-on-surface"
        onClick={() => change(step)}
      >
        +
      </button>
    </div>
  );
}
