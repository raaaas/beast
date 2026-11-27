import type { Master } from "../../state/types";

const FILTER_MIN = 200;
const FILTER_MAX = 18000;

function filterToSlider(filter: number): number {
  return Math.round((100 * Math.log(filter / FILTER_MIN)) / Math.log(FILTER_MAX / FILTER_MIN));
}

function sliderToFilter(slider: number): number {
  return Math.round(FILTER_MIN * (FILTER_MAX / FILTER_MIN) ** (slider / 100));
}

function Knob({
  label,
  value,
  min,
  max,
  readout,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  readout: string;
  onChange: (value: number) => void;
}) {
  const norm = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const angle = (135 + norm * 270) * (Math.PI / 180);
  const x = 32 + Math.cos(angle) * 13;
  const y = 32 + Math.sin(angle) * 13;
  const arcLength = 113 * norm;

  return (
    <div class="flex flex-col items-center gap-1 rounded-sm border border-outline bg-surface-raised p-2">
      <div class="knob">
        <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={label}>
          <circle
            cx="32"
            cy="32"
            r="24"
            fill="none"
            stroke="var(--color-outline)"
            stroke-width="5"
            stroke-dasharray="113 151"
            transform="rotate(135 32 32)"
            stroke-linecap="round"
          />
          <circle
            cx="32"
            cy="32"
            r="24"
            fill="none"
            stroke="var(--color-primary)"
            stroke-width="5"
            stroke-dasharray={`${arcLength} 151`}
            transform="rotate(135 32 32)"
            stroke-linecap="round"
          />
          <circle cx="32" cy="32" r="14" fill="var(--color-surface)" stroke="var(--color-outline)" />
          <line
            x1="32"
            y1="32"
            x2={x}
            y2={y}
            stroke="var(--color-primary)"
            stroke-width="2.5"
            stroke-linecap="round"
          />
        </svg>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          aria-label={label}
          onInput={(event) => onChange(Number(event.currentTarget.value))}
        />
      </div>
      <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">{label}</span>
      <span class="font-code text-[12px] tabular-nums text-primary">{readout}</span>
    </div>
  );
}

export function MasterPanel({
  master,
  onMaster,
}: {
  master: Master;
  onMaster: (patch: Partial<Master>) => void;
}) {
  const volumeDb = master.volume <= 0.001 ? "-∞" : (20 * Math.log10(master.volume)).toFixed(1);

  return (
    <aside
      aria-label="Master controls"
      class="flex w-[200px] shrink-0 flex-col justify-between gap-3 rounded-md border border-outline bg-surface p-3.5"
    >
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-label font-semibold uppercase tracking-wider text-primary">MASTER</span>
        <span class="font-code text-[12px] tabular-nums text-on-surface-dim">{volumeDb} dB</span>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <Knob
          label="FILTER"
          value={filterToSlider(master.filter)}
          min={0}
          max={100}
          readout={
            master.filter >= 1000
              ? `${(master.filter / 1000).toFixed(1)} kHz`
              : `${Math.round(master.filter)} Hz`
          }
          onChange={(slider) => onMaster({ filter: sliderToFilter(slider) })}
        />
        <Knob
          label="REVERB"
          value={Math.round(master.reverb * 100)}
          min={0}
          max={100}
          readout={`${Math.round(master.reverb * 100)}%`}
          onChange={(value) => onMaster({ reverb: value / 100 })}
        />
      </div>

      <div class="flex min-h-[160px] flex-1 flex-col items-center gap-2 rounded-sm border border-outline bg-surface-raised p-3">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">VOLUME</span>
        <div class="flex min-h-0 flex-1 items-center justify-center">
          <input
            type="range"
            class="fader"
            min="0"
            max="100"
            value={Math.round(master.volume * 100)}
            aria-label="Master volume fader"
            onInput={(event) => onMaster({ volume: Number(event.currentTarget.value) / 100 })}
          />
        </div>
        <span class="font-code text-[12px] tabular-nums text-primary">{volumeDb} dB</span>
      </div>

      <div class="rounded-sm border border-outline bg-surface-raised p-2 text-center">
        <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          SAFE LOOP ARMED
        </p>
        <p class="font-code text-[12px] text-on-surface">KICK 4X4</p>
      </div>
    </aside>
  );
}
