import { useRef, useState } from "preact/hooks";
import { Icon } from "./icons";
import type { TransportPhase } from "./transport";

export type EngineStatus = "idle" | "ready" | "panic" | "error";

function pad3(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(3, "0");
}

function dbLabel(volume: number): string {
  if (volume <= 0.001) return "-∞";
  return (20 * Math.log10(volume)).toFixed(1);
}

export function TransportBar({
  bpm,
  cycle,
  pos,
  volume,
  status,
  transport,
  latencyMs,
  onBpm,
  onVolume,
  onPanic,
  onTouch,
  onStop,
  onPause,
  onResume,
}: {
  bpm: number;
  cycle: number;
  pos: number;
  volume: number;
  status: EngineStatus;
  transport: TransportPhase;
  latencyMs: number | null;
  onBpm: (bpm: number) => void;
  onVolume: (volume: number) => void;
  onPanic: () => void;
  onTouch: () => void;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  const taps = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);
  const beat = Math.min(3, Math.floor(pos * 4));
  const paused = transport === "paused";
  const stopped = transport === "stopped";

  function handleTap() {
    onTouch();
    const now = performance.now();
    const recent = taps.current.filter((time) => now - time < 2200);
    recent.push(now);
    taps.current = recent.slice(-5);
    setTapCount(taps.current.length);
    if (taps.current.length < 2) return;
    const intervals: number[] = [];
    for (let i = 1; i < taps.current.length; i++) {
      const previous = taps.current[i - 1];
      const current = taps.current[i];
      if (previous !== undefined && current !== undefined) intervals.push(current - previous);
    }
    const average = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    if (average > 0) onBpm(Math.min(220, Math.max(40, Math.round(60000 / average))));
  }

  return (
    <header class="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-outline bg-surface px-4">
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2 border-r border-outline pr-3">
          <span class="h-2.5 w-2.5 rounded-full bg-primary" />
          <span class="font-display text-display font-bold tracking-tight text-on-surface">BEAST</span>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="flex h-12 items-center gap-2 rounded-sm border border-outline bg-surface-raised px-3 transition-colors hover:border-primary"
            aria-label="Set tempo by tapping"
            onClick={handleTap}
          >
            <span class="font-code text-display font-bold leading-none tabular-nums text-on-surface">
              {bpm}
            </span>
            <span class="font-label text-label uppercase tracking-wider text-on-surface-dim">BPM</span>
            {tapCount > 1 ? (
              <span class="font-label text-[12px] text-primary">{tapCount}</span>
            ) : null}
          </button>
          <button
            type="button"
            class="h-12 rounded-sm border border-outline bg-surface-raised px-3 font-label text-label uppercase tracking-wider text-on-surface transition-transform hover:border-on-surface-dim active:scale-[0.97]"
            onClick={handleTap}
          >
            TAP
          </button>
        </div>

        <div class="flex h-12 items-center gap-3 rounded-sm border border-outline bg-surface-raised px-3">
          <span class="font-code text-[22px] font-semibold leading-none tabular-nums text-primary">
            {pad3(cycle + 1)}:{beat + 1}
          </span>
          <div class="flex items-center gap-1.5" aria-label="Beat indicator">
            {[0, 1, 2, 3].map((index) => (
              <span
                key={index}
                class="beat-dot"
                data-on={index === beat && !stopped && status !== "idle"}
              />
            ))}
          </div>
        </div>

        <div class="flex items-center gap-1" aria-label="Transport controls">
          <button
            type="button"
            aria-label="Stop transport"
            title="Stop"
            disabled={stopped}
            class="flex h-11 w-11 items-center justify-center rounded-sm border border-outline bg-surface-raised text-on-surface transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
            onClick={onStop}
          >
            <Icon name="stop" size={20} />
          </button>
          <button
            type="button"
            aria-label={paused ? "Resume transport" : "Pause transport"}
            aria-pressed={paused}
            title={paused ? "Resume" : "Pause"}
            disabled={stopped}
            class="flex h-11 w-11 items-center justify-center rounded-sm border border-outline bg-surface-raised text-on-surface transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
            onClick={paused ? onResume : onPause}
          >
            <Icon name={paused ? "play" : "pause"} size={20} />
          </button>
        </div>
      </div>

      <div class="flex items-center gap-3">
        <div class="flex h-12 items-center gap-2 rounded-sm border border-outline bg-surface-raised px-3">
          <span class="text-on-surface-dim">
            <Icon name="volume" size={18} />
          </span>
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(volume * 100)}
            aria-label="Master volume"
            class="h-1 w-24 cursor-pointer accent-[var(--color-primary)]"
            onInput={(event) => onVolume(Number(event.currentTarget.value) / 100)}
          />
          <span class="w-9 font-label text-[12px] tabular-nums text-on-surface-dim">
            {dbLabel(volume)}
          </span>
        </div>

        {transport !== "running" ? (
          <span
            class={`inline-flex h-9 items-center gap-2 rounded-full border px-3 font-label text-[12px] uppercase tracking-wider ${
              paused
                ? "border-warning/50 bg-warning/10 text-warning"
                : "border-outline bg-surface-raised text-on-surface-dim"
            }`}
            data-transport={transport}
            role="status"
          >
            <span class={`h-2 w-2 rounded-full ${paused ? "bg-warning" : "bg-on-surface-dim"}`} />
            {paused ? "PAUSED" : "STOPPED"}
          </span>
        ) : (
          <div
            class="hidden h-9 items-center gap-2 rounded-full border border-outline bg-surface-raised px-3 font-label text-[12px] uppercase tracking-wider md:inline-flex"
            data-status={status}
          >
            <span
              class={`h-2 w-2 rounded-full ${
                status === "idle"
                  ? "bg-on-surface-dim"
                  : status === "panic" || status === "error"
                    ? "bg-danger"
                    : "bg-primary"
              }`}
            />
            <span class={status === "panic" || status === "error" ? "text-danger" : "text-primary"}>
              {status === "idle"
                ? "TAP TO START"
                : status === "panic"
                  ? "PANIC • SAFE LOOP"
                  : status === "error"
                    ? "ENGINE ERROR"
                    : latencyMs !== null
                      ? `LAT ${Math.round(latencyMs)} MS`
                      : "ENGINE OK"}
            </span>
          </div>
        )}

        <button
          type="button"
          class="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm bg-danger font-label text-label font-semibold uppercase tracking-wider text-white transition-transform active:scale-[0.97]"
          aria-label="Panic: fade out and start the safe loop"
          onClick={onPanic}
        >
          PANIC
        </button>
      </div>
    </header>
  );
}
