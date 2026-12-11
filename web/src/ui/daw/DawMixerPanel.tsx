import { useEffect, useState } from "preact/hooks";
import { dawAudioEngine } from "../../daw/audioEngine";
import type { GsChannel, GsEffect, GsEffectType, GsFilterType, GsSong } from "../../daw/types";

interface DawMixerPanelProps {
  song: GsSong;
  isPlaying: boolean;
  selectedChannelId: string;
  onSelectChannel: (channelId: string) => void;
  onAddChannel: () => void;
  onUpdateChannel: (
    channelId: string,
    patch: Partial<Pick<GsChannel, "name" | "gain" | "pan" | "toggle" | "solo">>,
  ) => void;
  onAddEffect: (channelId: string, type: GsEffectType) => void;
  onUpdateEffect: (effectId: string, patch: { toggle?: boolean; data?: Partial<GsEffect["data"]> }) => void;
  onRemoveEffect: (effectId: string) => void;
}

function gainToDb(gain: number): string {
  if (gain <= 0.005) return "-∞ dB";
  const db = 20 * Math.log10(gain);
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

export function DawMixerPanel({
  song,
  isPlaying,
  selectedChannelId,
  onSelectChannel,
  onAddChannel,
  onUpdateChannel,
  onAddEffect,
  onUpdateEffect,
  onRemoveEffect,
}: DawMixerPanelProps) {
  const [peaks, setPeaks] = useState<Record<string, number>>({});

  const channels = Object.values(song.channels).sort((a, b) => a.order - b.order);
  const activeChannel = song.channels[selectedChannelId] ?? song.channels.main ?? channels[0]!;
  const channelEffects = Object.values(song.effects)
    .filter((fx) => fx.dest === activeChannel.id)
    .sort((a, b) => a.order - b.order);

  useEffect(() => {
    if (!isPlaying) {
      setPeaks({});
      return;
    }
    const id = window.setInterval(() => {
      const next: Record<string, number> = {};
      for (const ch of Object.values(song.channels)) {
        next[ch.id] = dawAudioEngine.getChannelPeak(ch.id);
      }
      setPeaks(next);
    }, 65);
    return () => window.clearInterval(id);
  }, [isPlaying, song.channels]);

  return (
    <section
      aria-label="GridSound Channel Mixer and Effects Rack"
      data-testid="daw-mixer-panel"
      class="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto bg-background p-3 lg:grid-cols-[1.72fr_1fr] lg:overflow-hidden"
    >
      {/* Left: Channel Strips Console */}
      <div class="flex min-h-0 flex-col rounded-sm border border-outline bg-surface overflow-hidden">
        <div class="flex items-center justify-between gap-2 border-b border-outline px-3 py-2">
          <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
            Mixing Console ({channels.length} channels)
          </h3>
          <button
            type="button"
            onClick={onAddChannel}
            aria-label="Add mixer bus channel"
            class="rounded border border-outline bg-surface-raised px-2.5 py-1 font-label text-xs text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
          >
            + Bus
          </button>
        </div>

        <div class="flex min-h-0 flex-1 gap-1.5 overflow-x-auto p-2">
          {channels.map((ch) => {
            const isSelected = ch.id === activeChannel.id;
            const isMaster = ch.id === "main";
            const fxCount = Object.values(song.effects).filter(
              (fx) => fx.dest === ch.id && fx.toggle,
            ).length;
            const peakPct = Math.round((peaks[ch.id] ?? 0) * 100);

            return (
              <div
                key={ch.id}
                class={`flex min-w-[82px] flex-1 flex-col justify-between gap-2 rounded-sm border p-1.5 transition-colors ${
                  isSelected
                    ? "border-primary bg-surface-raised"
                    : "border-outline bg-background/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  aria-pressed={isSelected}
                  class="flex flex-col gap-1 text-left"
                >
                  <div class="flex items-center gap-1.5">
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: ch.color }}
                    />
                    <span class="truncate font-label text-xs font-semibold text-on-surface">
                      {ch.name}
                    </span>
                  </div>
                  <span class="font-mono text-xs text-on-surface-dim tabular-nums">
                    {fxCount} FX active
                  </span>
                </button>

                {/* Fader + Live Peak VU Bar */}
                <div class="flex h-[170px] items-center justify-center gap-3 py-1">
                  <div
                    class="relative h-full w-2.5 overflow-hidden rounded-sm bg-background border border-outline/70"
                    aria-hidden="true"
                  >
                    <div
                      class="absolute right-0 bottom-0 left-0 transition-all duration-75"
                      style={{
                        height: `${peakPct}%`,
                        backgroundColor: peakPct > 88 ? "#FF3B4E" : ch.color,
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="125"
                    value={Math.round(ch.gain * 100)}
                    aria-label={`${ch.name} volume fader`}
                    onInput={(e) =>
                      onUpdateChannel(ch.id, {
                        gain: Number((e.target as HTMLInputElement).value) / 100,
                      })
                    }
                    class="mix-fader"
                  />
                </div>

                {/* dB Readout + Pan */}
                <div class="flex flex-col gap-1.5">
                  <div class="text-center font-mono text-xs tabular-nums text-on-surface">
                    {gainToDb(ch.gain)}
                  </div>
                  <label class="flex flex-col gap-0.5 font-mono text-xs text-on-surface-dim">
                    <span class="flex justify-between">
                      <span>Pan</span>
                      <span class="tabular-nums">
                        {ch.pan === 0 ? "C" : ch.pan < 0 ? `L${Math.round(-ch.pan * 100)}` : `R${Math.round(ch.pan * 100)}`}
                      </span>
                    </span>
                    <input
                      type="range"
                      min="-100"
                      max="100"
                      step="5"
                      value={Math.round(ch.pan * 100)}
                      aria-label={`${ch.name} stereo pan`}
                      onInput={(e) =>
                        onUpdateChannel(ch.id, {
                          pan: Number((e.target as HTMLInputElement).value) / 100,
                        })
                      }
                      class="w-full accent-[var(--color-primary)]"
                    />
                  </label>
                </div>

                {/* Mute & Solo */}
                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-label={`${ch.toggle ? "Mute" : "Unmute"} ${ch.name}`}
                    aria-pressed={!ch.toggle}
                    onClick={() => onUpdateChannel(ch.id, { toggle: !ch.toggle })}
                    class={`rounded border py-1 font-mono text-xs font-semibold ${
                      !ch.toggle
                        ? "border-warning bg-warning/20 text-warning"
                        : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    disabled={isMaster}
                    aria-label={`${ch.solo ? "Unsolo" : "Solo"} ${ch.name}`}
                    aria-pressed={ch.solo}
                    onClick={() => onUpdateChannel(ch.id, { solo: !ch.solo })}
                    class={`rounded border py-1 font-mono text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${
                      ch.solo
                        ? "border-primary bg-primary text-[#0A0B10]"
                        : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Per-Channel Audio Effects Rack */}
      <div class="flex min-h-0 flex-col rounded-sm border border-outline bg-surface overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline px-3 py-2">
          <div class="flex items-center gap-2">
            <span
              class="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: activeChannel.color }}
            />
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              {activeChannel.name} FX Rack ({channelEffects.length})
            </h3>
          </div>

          <div class="flex flex-wrap items-center gap-1">
            {(["filter", "delay", "reverb", "distortion"] as GsEffectType[]).map((fxType) => (
              <button
                key={fxType}
                type="button"
                aria-label={`Add ${fxType} effect to ${activeChannel.name}`}
                onClick={() => onAddEffect(activeChannel.id, fxType)}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-label text-xs capitalize text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
              >
                + {fxType}
              </button>
            ))}
          </div>
        </div>

        <div class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
          {channelEffects.length === 0 ? (
            <div class="flex flex-1 flex-col items-center justify-center gap-2 rounded border border-dashed border-outline p-6 text-center">
              <p class="font-label text-xs uppercase tracking-wider text-on-surface-dim">
                No insert effects on {activeChannel.name}
              </p>
              <p class="text-xs text-on-surface-dim">
                Add a Filter, Delay, Reverb, or Distortion module above to process this channel.
              </p>
            </div>
          ) : (
            channelEffects.map((fx) => (
              <div
                key={fx.id}
                class={`flex flex-col gap-2.5 rounded border p-3 ${
                  fx.toggle ? "border-outline bg-surface-raised" : "border-outline/50 bg-background/60 opacity-65"
                }`}
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={fx.toggle}
                      aria-label={`Toggle ${fx.type} effect`}
                      onClick={() => onUpdateEffect(fx.id, { toggle: !fx.toggle })}
                      class={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                        fx.toggle
                          ? "border-primary bg-primary text-[#0A0B10]"
                          : "border-outline bg-surface text-on-surface-dim"
                      }`}
                    >
                      {fx.toggle ? "ON" : "BYP"}
                    </button>
                    <span class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                      {fx.type}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${fx.type} effect`}
                    onClick={() => onRemoveEffect(fx.id)}
                    class="rounded border border-outline px-2 py-0.5 font-label text-xs text-on-surface-dim hover:border-danger hover:text-danger"
                  >
                    Remove
                  </button>
                </div>

                {fx.type === "filter" ? (
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span>Mode</span>
                      <select
                        aria-label="Filter effect mode"
                        value={fx.data.filterType ?? "lowpass"}
                        onChange={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { filterType: (e.target as HTMLSelectElement).value as GsFilterType },
                          })
                        }
                        class="rounded border border-outline bg-surface px-2 py-1 font-mono text-xs text-on-surface"
                      >
                        <option value="lowpass">Lowpass</option>
                        <option value="highpass">Highpass</option>
                        <option value="bandpass">Bandpass</option>
                        <option value="peaking">Peaking EQ</option>
                      </select>
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Freq</span>
                        <span class="tabular-nums text-on-surface">{Math.round(fx.data.frequency ?? 2400)} Hz</span>
                      </span>
                      <input
                        type="range"
                        min="80"
                        max="16000"
                        step="20"
                        value={Math.round(fx.data.frequency ?? 2400)}
                        aria-label="Filter effect frequency"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { frequency: Number((e.target as HTMLInputElement).value) },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Q</span>
                        <span class="tabular-nums text-on-surface">{(fx.data.Q ?? 1.5).toFixed(1)}</span>
                      </span>
                      <input
                        type="range"
                        min="5"
                        max="180"
                        value={Math.round((fx.data.Q ?? 1.5) * 10)}
                        aria-label="Filter effect resonance"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { Q: Number((e.target as HTMLInputElement).value) / 10 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                  </div>
                ) : null}

                {fx.type === "delay" ? (
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Time</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.delayTime ?? 0.32) * 1000)}ms</span>
                      </span>
                      <input
                        type="range"
                        min="40"
                        max="1000"
                        step="10"
                        value={Math.round((fx.data.delayTime ?? 0.32) * 1000)}
                        aria-label="Delay time"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { delayTime: Number((e.target as HTMLInputElement).value) / 1000 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Feedback</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.feedback ?? 0.35) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="85"
                        value={Math.round((fx.data.feedback ?? 0.35) * 100)}
                        aria-label="Delay feedback"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { feedback: Number((e.target as HTMLInputElement).value) / 100 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Mix</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.mix ?? 0.3) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((fx.data.mix ?? 0.3) * 100)}
                        aria-label="Delay wet mix"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { mix: Number((e.target as HTMLInputElement).value) / 100 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                  </div>
                ) : null}

                {fx.type === "reverb" ? (
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Decay</span>
                        <span class="tabular-nums text-on-surface">{(fx.data.decay ?? 2.2).toFixed(1)}s</span>
                      </span>
                      <input
                        type="range"
                        min="5"
                        max="45"
                        value={Math.round((fx.data.decay ?? 2.2) * 10)}
                        aria-label="Reverb decay"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { decay: Number((e.target as HTMLInputElement).value) / 10 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Mix</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.mix ?? 0.35) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((fx.data.mix ?? 0.35) * 100)}
                        aria-label="Reverb wet mix"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { mix: Number((e.target as HTMLInputElement).value) / 100 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                  </div>
                ) : null}

                {fx.type === "distortion" ? (
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Drive</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.drive ?? 0.4) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((fx.data.drive ?? 0.4) * 100)}
                        aria-label="Distortion drive"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { drive: Number((e.target as HTMLInputElement).value) / 100 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    <label class="flex flex-col gap-1 font-mono text-xs text-on-surface-dim">
                      <span class="flex justify-between">
                        <span>Mix</span>
                        <span class="tabular-nums text-on-surface">{Math.round((fx.data.mix ?? 0.5) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((fx.data.mix ?? 0.5) * 100)}
                        aria-label="Distortion wet mix"
                        onInput={(e) =>
                          onUpdateEffect(fx.id, {
                            data: { mix: Number((e.target as HTMLInputElement).value) / 100 },
                          })
                        }
                        class="w-full accent-[var(--color-primary)]"
                      />
                    </label>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
