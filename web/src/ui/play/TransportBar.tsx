import { useEffect, useRef, useState } from "preact/hooks";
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

function formatBpm(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function normalizeBpm(value: number): number {
  return Math.round(Math.min(200, Math.max(60, value)) * 10) / 10;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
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
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const cancelEdit = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const beat = Math.min(3, Math.floor(pos * 4));
  const paused = transport === "paused";
  const stopped = transport === "stopped";

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  function handleTap() {
    onTouch();
    const now = performance.now();
    const last = taps.current[taps.current.length - 1];
    if (last !== undefined && now - last > 2500) {
      taps.current = [now];
    } else {
      taps.current = [...taps.current, now].slice(-5);
    }
    setTapCount(taps.current.length);

    const gaps: number[] = [];
    for (let index = 1; index < taps.current.length; index++) {
      const previous = taps.current[index - 1];
      const current = taps.current[index];
      if (previous === undefined || current === undefined) continue;
      const gap = current - previous;
      if (gap > 0 && gap <= 2500) gaps.push(gap);
    }
    if (gaps.length < 2) return;
    const center = median(gaps);
    if (center > 0) onBpm(normalizeBpm(60000 / center));
  }

  function beginEdit() {
    cancelEdit.current = false;
    setDraft(formatBpm(bpm));
    setEditing(true);
  }

  function commitEdit() {
    if (cancelEdit.current) {
      cancelEdit.current = false;
      setEditing(false);
      return;
    }
    const parsed = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(parsed) && parsed >= 60 && parsed <= 200) {
      onBpm(normalizeBpm(parsed));
      taps.current = [];
      setTapCount(0);
    }
    setEditing(false);
  }

  return (
    <header class="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-outline bg-surface px-4">
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2 border-r border-outline pr-3">
          <span class="h-2.5 w-2.5 rounded-full bg-primary" />
          <span class="font-display text-display font-bold tracking-tight text-on-surface">BEAST</span>
        </div>

        <div class="flex items-center gap-2">
          {editing ? (
            <div class="flex h-12 items-center gap-2 rounded-sm border border-primary bg-surface-raised px-3">
              <input
                ref={inputRef}
                type="number"
                min="60"
                max="200"
                step="0.1"
                value={draft}
                aria-label="BPM value"
                class="w-[5.5rem] bg-transparent font-code text-display font-bold leading-none tabular-nums text-on-surface outline-none"
                onInput={(event) => setDraft(event.currentTarget.value)}
                onBlur={commitEdit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    cancelEdit.current = true;
                    setEditing(false);
                  }
                }}
              />
              <span class="font-label text-label uppercase tracking-wider text-on-surface-dim">BPM</span>
            </div>
          ) : (
            <button
              type="button"
              class="flex h-12 items-center gap-2 rounded-sm border border-outline bg-surface-raised px-3 transition-colors hover:border-primary"
              aria-label="Edit BPM"
              title="Click to type a BPM"
              onClick={beginEdit}
            >
              <span class="font-code text-display font-bold leading-none tabular-nums text-on-surface">
                {formatBpm(bpm)}
              </span>
              <span class="font-label text-label uppercase tracking-wider text-on-surface-dim">BPM</span>
              {tapCount > 1 ? (
                <span class="font-label text-[12px] text-primary">{tapCount}</span>
              ) : null}
            </button>
          )}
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
