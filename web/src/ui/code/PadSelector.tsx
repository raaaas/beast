import { COLUMNS } from "../../state/demoProject";
import type { Pad } from "../../state/types";
import { Icon } from "../play/icons";

export function PadSelector({
  pads,
  selectedId,
  playingIds,
  onSelect,
}: {
  pads: readonly Pad[];
  selectedId: string;
  playingIds: readonly string[];
  onSelect: (padId: string) => void;
}) {
  return (
    <aside
      aria-label="Pad selector"
      class="flex min-h-0 w-[230px] shrink-0 flex-col rounded-md border border-outline bg-surface p-3"
    >
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-label uppercase tracking-wider text-on-surface-dim">PAD TREE</span>
        <span class="font-code text-[12px] text-on-surface-dim">{pads.length} PADS</span>
      </div>

      <div class="mt-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
        {COLUMNS.map((column) => {
          const columnPads = pads
            .filter((pad) => pad.col === column.col)
            .sort((a, b) => a.row - b.row);
          const color = `var(--color-group-${column.group})`;
          return (
            <div key={column.col} class="flex flex-col gap-1">
              <div class="flex items-center gap-2 px-2 py-1">
                <span class="h-2 w-2 rounded-full" style={`background:${color}`} />
                <span
                  class="font-label text-[12px] font-semibold uppercase tracking-wider"
                  style={`color:${color}`}
                >
                  {column.name}
                </span>
              </div>
              {columnPads.map((pad) => {
                const selected = pad.id === selectedId;
                const playing = playingIds.includes(pad.id);
                return (
                  <button
                    key={pad.id}
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    aria-label={pad.label}
                    class={`flex min-h-[36px] items-center justify-between gap-2 rounded-sm px-3 py-1.5 text-left font-label text-[12px] uppercase tracking-wide ${
                      selected
                        ? "border border-primary bg-surface-raised text-primary"
                        : "text-on-surface-dim hover:bg-surface-raised hover:text-on-surface"
                    }`}
                    onClick={() => onSelect(pad.id)}
                  >
                    <span class="truncate">{pad.label}</span>
                    <span class="flex shrink-0 items-center gap-1">
                      {playing ? (
                        <span class="h-1.5 w-1.5 rounded-full" style={`background:${color}`} title="Playing" />
                      ) : null}
                      {pad.locked ? (
                        <span aria-label="Locked">
                          <Icon name="lock" size={12} />
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
