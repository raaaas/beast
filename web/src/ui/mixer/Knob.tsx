import { useRef } from "preact/hooks";

export function Knob({
  label,
  value,
  min,
  max,
  readout,
  color = "var(--color-primary)",
  size = 56,
  log = false,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  readout: string;
  color?: string;
  size?: number;
  log?: boolean;
  step?: number;
  onChange: (value: number, dragging: boolean) => void;
}) {
  const dragging = useRef(false);
  const sliderRef = useRef(0);

  const ratio = log
    ? Math.log(Math.max(min, value) / min) / Math.log(max / min)
    : (value - min) / (max - min);
  const norm = Math.min(1, Math.max(0, ratio));
  const sliderValue = log ? Math.round(norm * 100) : value;
  sliderRef.current = sliderValue;
  const angle = (135 + norm * 270) * (Math.PI / 180);
  const x = 32 + Math.cos(angle) * 13;
  const y = 32 + Math.sin(angle) * 13;

  function commit(nextSlider: number, isDragging: boolean) {
    const next = log ? Math.round(min * (max / min) ** (nextSlider / 100)) : nextSlider;
    sliderRef.current = nextSlider;
    onChange(next, isDragging);
  }

  return (
    <div class="flex flex-col items-center gap-0.5">
      <div class="relative" style={`width:${size}px;height:${size}px`}>
        <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label}>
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
            stroke={color}
            stroke-width="5"
            stroke-dasharray={`${113 * norm} 151`}
            transform="rotate(135 32 32)"
            stroke-linecap="round"
          />
          <circle cx="32" cy="32" r="14" fill="var(--color-surface)" stroke="var(--color-outline)" />
          <line x1="32" y1="32" x2={x} y2={y} stroke={color} stroke-width="2.5" stroke-linecap="round" />
        </svg>
        <input
          class="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
          type="range"
          min={log ? 0 : min}
          max={log ? 100 : max}
          step={log ? 1 : step}
          value={sliderValue}
          aria-label={label}
          onPointerDown={() => {
            dragging.current = true;
          }}
          onPointerUp={() => {
            dragging.current = false;
            commit(sliderRef.current, false);
          }}
          onBlur={() => {
            if (!dragging.current) return;
            dragging.current = false;
            commit(sliderRef.current, false);
          }}
          onInput={(event) => {
            const nextSlider = Number(event.currentTarget.value);
            sliderRef.current = nextSlider;
            commit(nextSlider, dragging.current);
          }}
        />
      </div>
      <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">{label}</span>
      <span class="font-code text-[11px] tabular-nums text-on-surface">{readout}</span>
    </div>
  );
}
