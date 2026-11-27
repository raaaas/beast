import type { Ev } from "../../engine/validator";
import type { Group } from "../../state/types";

export function PreviewStrip({ events, group }: { events: readonly Ev[]; group: Group }) {
  const color = `var(--color-group-${group})`;
  return (
    <div class="flex flex-col gap-1.5 rounded-sm border border-outline bg-surface-raised p-3">
      <div class="flex items-center justify-between font-label text-[11px] uppercase tracking-wider text-on-surface-dim">
        <span>PREVIEW • 2 CYCLES</span>
        <span>{events.length} EVENTS</span>
      </div>
      <div class="relative h-10 w-full overflow-hidden rounded-sm bg-background">
        <span class="absolute inset-y-0 left-1/2 w-px bg-outline" aria-hidden="true" />
        {events.map((event, index) => {
          const left = Math.max(0, Math.min(100, (event.start / 2) * 100));
          const rawWidth = Math.max(0.6, Math.min(100 - left, ((event.end - event.start) / 2) * 100));
          const width = Math.max(0.45, rawWidth - 0.35);
          return (
            <span
              key={`${index}-${event.start}-${event.end}`}
              class="absolute top-1.5 h-7 rounded-sm opacity-90"
              style={`left:${left}%;width:${width}%;background:${color}`}
              title={`cycle ${event.start.toFixed(2)}–${event.end.toFixed(2)}`}
            />
          );
        })}
        {events.length === 0 ? (
          <span class="absolute inset-0 flex items-center justify-center font-label text-[11px] uppercase text-on-surface-dim">
            NO VALID PREVIEW
          </span>
        ) : null}
      </div>
      <div class="flex justify-between font-label text-[10px] uppercase text-on-surface-dim">
        <span>CYCLE 1</span>
        <span>CYCLE 2</span>
      </div>
    </div>
  );
}
