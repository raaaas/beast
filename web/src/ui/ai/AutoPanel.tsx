import type { AiSettings, AiState } from "../../ai/controller";
import { MoodPad } from "./MoodPad";

export function AutoPanel({
  settings,
  state,
  onChange,
  onStart,
  onStop,
}: {
  settings: AiSettings;
  state: AiState;
  onChange: (patch: Partial<AiSettings>) => void;
  onStart: () => void;
  onStop: () => void;
}) {
  return (
    <div class="flex min-h-0 flex-col gap-2 rounded-md border border-outline bg-surface p-3">
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">AUTO</span>
        <span class={`font-code text-[12px] ${state.busy ? "text-warning" : "text-on-surface-dim"}`}>
          {state.busy ? "GENERATING…" : state.autoRunning ? "LISTENING" : "IDLE"}
        </span>
      </div>

      <div class="flex gap-2">
        <div class="flex w-12 shrink-0 flex-col items-center gap-1">
          <span class="font-label text-[12px] uppercase text-on-surface-dim">ENERGY</span>
          <input
            type="range"
            class="mix-fader"
            style="height:110px"
            min="0"
            max="100"
            value={Math.round(settings.energy * 100)}
            aria-label="Energy"
            onInput={(event) => onChange({ energy: Number(event.currentTarget.value) / 100 })}
          />
          <span class="font-code text-[12px] text-primary">{Math.round(settings.energy * 100)}%</span>
        </div>
        <MoodPad
          x={settings.moodX}
          y={settings.moodY}
          onChange={(moodX, moodY) => onChange({ moodX, moodY })}
        />
      </div>

      <div class="flex flex-col gap-1 border-t border-outline pt-2">
        <span class="font-label text-[12px] uppercase text-on-surface-dim">CHANGE EVERY</span>
        <div class="grid grid-cols-4 gap-1">
          {[1, 2, 4, 8].map((bars) => (
            <button
              key={bars}
              type="button"
              aria-pressed={settings.bars === bars}
              class={`h-8 rounded-sm border font-label text-[12px] uppercase ${
                settings.bars === bars
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-outline bg-surface-raised text-on-surface-dim"
              }`}
              onClick={() => onChange({ bars })}
            >
              {bars}B
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        class={`h-11 rounded-sm font-label text-[12px] font-bold uppercase ${
          state.autoRunning ? "border border-danger/60 bg-danger/15 text-danger" : "bg-primary text-background"
        }`}
        onClick={state.autoRunning ? onStop : onStart}
      >
        {state.autoRunning ? "STOP AUTO" : "START AUTO"}
      </button>
      <div class="flex justify-between font-code text-[12px] text-on-surface-dim">
        <span>ACCEPTED {state.accepted}</span>
        <span>SKIPPED {state.skipped}</span>
      </div>
    </div>
  );
}
