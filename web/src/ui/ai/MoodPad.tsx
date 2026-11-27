import { useRef } from "preact/hooks";

export function MoodPad({
  x,
  y,
  onChange,
}: {
  x: number;
  y: number;
  onChange: (x: number, y: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef(false);

  function update(event: PointerEvent) {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const nextX = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const nextY = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    onChange(nextX, 1 - nextY);
  }

  return (
    <div class="flex flex-1 flex-col gap-1">
      <div class="flex justify-between font-label text-[12px] uppercase text-on-surface-dim">
        <span>DARK</span>
        <span class="text-on-surface">MOOD XY</span>
        <span>BRIGHT</span>
      </div>
      <div
        ref={ref}
        role="slider"
        aria-label="Mood XY pad"
        aria-valuetext={`x ${Math.round(x * 100)} percent, y ${Math.round(y * 100)} percent`}
        tabindex={0}
        class="relative min-h-[120px] flex-1 cursor-crosshair overflow-hidden rounded-md border border-outline bg-surface-raised"
        onPointerDown={(event) => {
          active.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          update(event);
        }}
        onPointerMove={(event) => {
          if (active.current) update(event);
        }}
        onPointerUp={(event) => {
          active.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
      >
        <span class="absolute inset-x-0 top-1/2 h-px bg-outline" />
        <span class="absolute inset-y-0 left-1/2 w-px bg-outline" />
        <span
          class="ai-gradient absolute h-5 w-5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-primary"
          style={`left:${x * 100}%;bottom:${y * 100}%`}
        />
        <span class="absolute bottom-1 left-1 font-label text-[12px] uppercase text-on-surface-dim">SPARSE</span>
        <span class="absolute bottom-1 right-1 font-label text-[12px] uppercase text-on-surface-dim">DENSE</span>
      </div>
    </div>
  );
}
