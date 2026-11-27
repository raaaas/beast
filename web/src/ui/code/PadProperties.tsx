import { COLUMNS } from "../../state/demoProject";
import type { Pad, PadMode, Quantize } from "../../state/types";

const MODES: readonly PadMode[] = ["loop", "oneshot", "toggle", "hold"];
const MODE_LABELS: Record<PadMode, string> = {
  loop: "LOOP",
  oneshot: "ONE-SHOT",
  toggle: "TOGGLE",
  hold: "HOLD",
};
const QUANTIZES: readonly Quantize[] = ["cycle", "half", "beat", "now"];

export function PadProperties({
  pad,
  onPatch,
}: {
  pad: Pad;
  onPatch: (patch: Partial<Pad>) => void;
}) {
  const column = COLUMNS.find((item) => item.col === pad.col);
  const color = `var(--color-group-${pad.group})`;
  const locked = pad.locked;

  return (
    <aside
      aria-label="Pad properties"
      class="flex min-h-0 w-[260px] shrink-0 flex-col gap-3 overflow-y-auto rounded-md border border-outline bg-surface p-3.5"
    >
      <span class="border-b border-outline pb-2 font-label text-label uppercase tracking-wider text-on-surface-dim">
        PAD PROPERTIES
      </span>

      <label class="flex flex-col gap-1.5">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">PAD NAME</span>
        <input
          type="text"
          aria-label="Pad name"
          value={pad.label}
          maxLength={10}
          disabled={locked}
          class="h-10 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[13px] uppercase text-on-surface disabled:opacity-50"
          onInput={(event) => onPatch({ label: event.currentTarget.value })}
        />
      </label>

      <div class="flex flex-col gap-1.5">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">GROUP (FIXED BY COLUMN)</span>
        <div class="flex items-center gap-2 rounded-sm border border-outline bg-surface-raised px-3 py-2">
          <span class="h-2 w-2 rounded-full" style={`background:${color}`} />
          <span class="font-label text-[12px] uppercase tracking-wider" style={`color:${color}`}>
            {column?.name ?? pad.group}
          </span>
          <span class="ml-auto font-code text-[12px] text-on-surface-dim">COL {pad.col + 1}</span>
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">MODE</span>
        <div class="grid grid-cols-2 gap-1.5">
          {MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={locked}
              aria-pressed={pad.mode === mode}
              class={`min-h-[36px] rounded-sm border font-label text-[12px] uppercase tracking-wider disabled:opacity-40 ${
                pad.mode === mode
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-outline bg-surface-raised text-on-surface-dim"
              }`}
              onClick={() => onPatch({ mode })}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">QUANTIZE</span>
        <div class="grid grid-cols-4 gap-1">
          {QUANTIZES.map((quantize) => (
            <button
              key={quantize}
              type="button"
              disabled={locked}
              aria-pressed={pad.quantize === quantize}
              class={`min-h-[34px] rounded-sm border font-label text-[12px] uppercase disabled:opacity-40 ${
                pad.quantize === quantize
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-outline bg-surface-raised text-on-surface-dim"
              }`}
              onClick={() => onPatch({ quantize })}
            >
              {quantize}
            </button>
          ))}
        </div>
      </div>

      <div class="flex items-center justify-between rounded-sm border border-outline bg-surface-raised px-3 py-2.5">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface">LOCK PAD</span>
        <button
          type="button"
          role="switch"
          aria-checked={pad.locked}
          aria-label="Lock pad"
          class={`flex h-7 w-12 items-center rounded-full border border-outline p-1 ${
            pad.locked ? "justify-end bg-primary" : "justify-start bg-background"
          }`}
          onClick={() => onPatch({ locked: !pad.locked })}
        >
          <span
            class={`h-4 w-4 rounded-full ${pad.locked ? "bg-background" : "bg-on-surface-dim"}`}
          />
        </button>
      </div>

      {locked ? (
        <p class="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 font-label text-[12px] uppercase tracking-wider text-warning">
          LOCKED — CODE AND PROPERTY EDITS BLOCKED
        </p>
      ) : null}
    </aside>
  );
}
