import { useRef } from "preact/hooks";
import type { ColumnMeta } from "../../state/demoProject";
import { mixerApplyMode } from "./mixerQuantize";
import { Knob } from "./Knob";
import type { Channel, Quantize } from "../../state/types";

function dbLabel(gain: number): string {
  if (gain <= 0.001) return "-∞";
  return `${(20 * Math.log10(gain)).toFixed(1)}`;
}

function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.01) return "C";
  return pan < 0 ? `L${Math.round(Math.abs(pan) * 100)}` : `R${Math.round(pan * 100)}`;
}

function lpfLabel(lpf: number): string {
  return lpf >= 1000 ? `${(lpf / 1000).toFixed(1)}k` : `${Math.round(lpf)}`;
}

export function ChannelStrip({
  meta,
  channel,
  onPatch,
}: {
  meta: ColumnMeta;
  channel: Channel;
  onPatch: (patch: Partial<Channel>, at: Quantize) => void;
}) {
  const color = `var(--color-group-${meta.group})`;
  const dragging = useRef(false);
  const gainRef = useRef(channel.gain);
  gainRef.current = channel.gain;

  return (
    <div class="flex min-h-0 flex-col items-center gap-2 rounded-md border border-outline bg-surface p-2">
      <div class="w-full border-b-2 pb-1 text-center" style={`border-color:${color}`}>
        <span class="font-label text-[12px] uppercase tracking-wider" style={`color:${color}`}>
          {meta.name}
        </span>
      </div>

      <div class="flex w-full items-center justify-center gap-2">
        <Knob
          label="PAN"
          value={channel.pan}
          min={-1}
          max={1}
          step={0.01}
          size={44}
          readout={panLabel(channel.pan)}
          color={color}
          onChange={(pan, isDragging) => onPatch({ pan }, mixerApplyMode(isDragging))}
        />
        <Knob
          label="LPF"
          value={channel.lpf}
          min={200}
          max={18000}
          size={44}
          log
          readout={lpfLabel(channel.lpf)}
          color={color}
          onChange={(lpf, isDragging) => onPatch({ lpf }, mixerApplyMode(isDragging))}
        />
      </div>

      <div class="flex min-h-[150px] flex-1 items-center justify-center gap-2">
        <div class="flex h-full flex-col justify-end overflow-hidden rounded-full bg-background p-0.5" style="width:10px">
          <div
            class="w-full rounded-full"
            style={`height:${Math.min(100, (channel.gain / 1.5) * 100)}%;background:${color}`}
          />
        </div>
        <input
          type="range"
          class="mix-fader"
          min="0"
          max="150"
          step="0.5"
          value={Math.round(channel.gain * 100)}
          aria-label={`${meta.name} gain`}
          onPointerDown={() => {
            dragging.current = true;
          }}
          onPointerUp={() => {
            dragging.current = false;
            onPatch({ gain: gainRef.current }, "cycle");
          }}
          onBlur={() => {
            if (!dragging.current) return;
            dragging.current = false;
            onPatch({ gain: gainRef.current }, "cycle");
          }}
          onInput={(event) => {
            const gain = Number(event.currentTarget.value) / 100;
            gainRef.current = gain;
            onPatch({ gain }, mixerApplyMode(dragging.current));
          }}
        />
      </div>
      <span class="font-code text-[12px] tabular-nums text-on-surface">{dbLabel(channel.gain)} dB</span>

      <div class="grid w-full grid-cols-2 gap-1">
        <button
          type="button"
          aria-label={`${meta.name} mute`}
          aria-pressed={channel.muted}
          class={`h-10 rounded-sm border font-label text-[12px] uppercase ${
            channel.muted
              ? "border-warning bg-warning text-background"
              : "border-outline bg-surface-raised text-on-surface-dim"
          }`}
          onClick={() => onPatch({ muted: !channel.muted }, "cycle")}
        >
          MUTE
        </button>
        <button
          type="button"
          aria-label={`${meta.name} solo`}
          aria-pressed={channel.solo}
          class={`h-10 rounded-sm border font-label text-[12px] uppercase ${
            channel.solo ? "text-background" : "border-outline bg-surface-raised text-on-surface-dim"
          }`}
          style={channel.solo ? `border-color:${color};background:${color}` : undefined}
          onClick={() => onPatch({ solo: !channel.solo }, "cycle")}
        >
          SOLO
        </button>
      </div>
    </div>
  );
}
