import type { WalzerTrack } from "../../walzer/compiler";

interface WalzerTimelineProps {
  tracks: WalzerTrack[];
  totalBars: number;
  activeBar: number;
  intensity: number;
  onIntensityChange: (v: number) => void;
  onToggleMute: (trackName: string) => void;
  onUpdateDuring: (trackName: string, start: number, end: number) => void;
  onUpdateGain: (trackName: string, gain: number) => void;
  onRemoveTrack: (trackName: string) => void;
}

export function WalzerTimeline({
  tracks,
  totalBars,
  activeBar,
  intensity,
  onIntensityChange,
  onToggleMute,
  onUpdateDuring,
  onUpdateGain,
  onRemoveTrack,
}: WalzerTimelineProps) {
  const bars = Array.from({ length: totalBars }, (_, i) => i + 1);

  function handleCellClick(track: WalzerTrack, bar: number) {
    const primary = track.ranges[0] ?? { start: 1, end: totalBars };
    if (bar < primary.start) {
      onUpdateDuring(track.name, bar, primary.end);
    } else if (bar > primary.end) {
      onUpdateDuring(track.name, primary.start, bar);
    } else {
      // Clicked inside existing range: shrink closest edge
      const distStart = bar - primary.start;
      const distEnd = primary.end - bar;
      if (primary.start === primary.end) {
        onUpdateDuring(track.name, 1, totalBars);
      } else if (distStart <= distEnd) {
        onUpdateDuring(track.name, Math.min(primary.end, bar + 1), primary.end);
      } else {
        onUpdateDuring(track.name, primary.start, Math.max(primary.start, bar - 1));
      }
    }
  }

  return (
    <section
      aria-label="Walzer arrangement timeline"
      class="flex shrink-0 flex-col rounded-sm border border-outline bg-surface"
    >
      {/* Header & Intensity Performance Fader */}
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-outline px-3 py-2">
        <div class="flex items-center gap-2">
          <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
            ARRANGEMENT TIMELINE
          </h3>
          <span class="font-mono text-[11px] text-on-surface-dim">
            Click bars to reshape .during() ranges
          </span>
        </div>

        <label class="flex items-center gap-2.5">
          <span class="font-label text-[11px] font-semibold uppercase tracking-wider text-primary">
            INTENSITY {Math.round(intensity * 100)}%
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={intensity}
            onInput={(e) => onIntensityChange(Number((e.target as HTMLInputElement).value))}
            class="h-1.5 w-28 accent-primary"
          />
        </label>
      </div>

      {/* Bar ruler + track lanes */}
      <div class="overflow-x-auto">
        <div class="min-w-[580px]">
          {/* Ruler */}
          <div class="grid grid-cols-[190px_1fr_92px] border-b border-outline/60 bg-background/60 px-2 py-1">
            <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
              TRACK LAYER
            </span>
            <div
              class="grid gap-0.5"
              style={{ gridTemplateColumns: `repeat(${totalBars}, minmax(0, 1fr))` }}
            >
              {bars.map((bar) => (
                <div
                  key={bar}
                  class={`text-center font-mono text-[10px] ${
                    bar === activeBar
                      ? "rounded-sm bg-primary/20 font-bold text-primary"
                      : bar % 4 === 1
                        ? "text-on-surface"
                        : "text-on-surface-dim/60"
                  }`}
                >
                  {bar}
                </div>
              ))}
            </div>
            <span class="text-right font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
              GAIN
            </span>
          </div>

          {/* Tracks */}
          <div class="divide-y divide-outline/40">
            {tracks.length === 0 ? (
              <div class="px-3 py-4 text-center font-mono text-xs text-on-surface-dim">
                Add a layer from the Sound Board or type `kick: s("bd*4")` in the editor.
              </div>
            ) : (
              tracks.map((track) => {
                const gatedOut = !track.muted && intensity + 0.001 < track.minIntensity;
                return (
                  <div
                    key={`${track.name}-${track.line}`}
                    class={`grid grid-cols-[190px_1fr_92px] items-center gap-2 px-2 py-1.5 transition-opacity ${
                      track.muted || gatedOut ? "opacity-45" : "opacity-100"
                    }`}
                  >
                    {/* Track controls */}
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="h-5 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: track.color }}
                      />
                      <button
                        type="button"
                        onClick={() => onToggleMute(track.name)}
                        title={track.muted ? "Unmute track" : "Mute track (_prefix)"}
                        class={`h-6 w-6 shrink-0 rounded-sm border font-label text-[10px] font-bold ${
                          track.muted
                            ? "border-rose-500/70 bg-rose-500/20 text-rose-300"
                            : "border-outline bg-surface-raised text-on-surface hover:border-primary"
                        }`}
                      >
                        M
                      </button>
                      <div class="min-w-0 flex-1">
                        <div class="truncate font-mono text-xs font-semibold text-on-surface">
                          {track.name}
                        </div>
                        {track.minIntensity > 0 ? (
                          <div class="font-mono text-[9px] text-on-surface-dim">
                            int ≥ {Math.round(track.minIntensity * 100)}%
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveTrack(track.name)}
                        title="Remove track"
                        class="h-6 w-6 shrink-0 rounded-sm text-xs text-on-surface-dim hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        ×
                      </button>
                    </div>

                    {/* Bar cells */}
                    <div
                      class="grid gap-0.5"
                      style={{ gridTemplateColumns: `repeat(${totalBars}, minmax(0, 1fr))` }}
                    >
                      {bars.map((bar) => {
                        const active = track.ranges.some((r) => bar >= r.start && bar <= r.end);
                        const isPlayhead = bar === activeBar;
                        return (
                          <button
                            key={bar}
                            type="button"
                            onClick={() => handleCellClick(track, bar)}
                            title={`${track.name} bar ${bar} — click to resize .during()`}
                            class={`h-6 rounded-[2px] border transition-colors ${
                              isPlayhead ? "ring-1 ring-white/80" : ""
                            } ${
                              active
                                ? "border-transparent"
                                : "border-outline/30 bg-background/50 hover:bg-surface-raised"
                            }`}
                            style={
                              active
                                ? {
                                    backgroundColor: track.color,
                                    opacity: track.muted ? 0.3 : gatedOut ? 0.35 : 0.86,
                                  }
                                : undefined
                            }
                          />
                        );
                      })}
                    </div>

                    {/* Gain slider */}
                    <div class="flex items-center justify-end gap-1.5">
                      <input
                        type="range"
                        min={0}
                        max={1.2}
                        step={0.05}
                        value={track.gain}
                        aria-label={`${track.name} gain`}
                        onInput={(e) =>
                          onUpdateGain(track.name, Number((e.target as HTMLInputElement).value))
                        }
                        class="h-1.5 w-14 accent-primary"
                      />
                      <span class="w-7 text-right font-mono text-[10px] text-on-surface-dim">
                        {Math.round(track.gain * 100)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
