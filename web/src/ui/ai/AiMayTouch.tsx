import { COLUMNS } from "../../state/demoProject";
import type { Studio } from "../studio/useStudio";

export function AiMayTouch({ studio }: { studio: Studio }) {
  return (
    <div class="flex flex-col gap-1.5">
      <span class="border-b border-outline pb-2 font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
        AI MAY TOUCH
      </span>
      {COLUMNS.map((column) => {
        const channel = studio.project.channels.find((item) => item.col === column.col);
        const allowed = channel?.aiAllowed ?? false;
        const color = `var(--color-group-${column.group})`;
        return (
          <div
            key={column.col}
            class="flex items-center justify-between rounded-sm border border-outline bg-surface-raised px-2 py-1.5"
          >
            <span class="truncate font-label text-[11px] uppercase tracking-wider" style={`color:${color}`}>
              {column.name.toUpperCase()}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allowed}
              aria-label={`AI may touch ${column.name.toUpperCase()}`}
              class={`flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 ${
                allowed ? "justify-end border-primary bg-primary/20" : "justify-start border-outline bg-background"
              }`}
              onClick={() => studio.updateChannel(column.col, { aiAllowed: !allowed }, "cycle")}
            >
              <span class={`h-4 w-4 rounded-full ${allowed ? "bg-primary" : "bg-on-surface-dim"}`} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
