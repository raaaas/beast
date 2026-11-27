import type { Pad, Project } from "../../state/types";
import { COLUMNS } from "../../state/demoProject";
import { EmptyPad, PadButton } from "./Pad";
import { Icon } from "./icons";
import { isSceneActive, type PlaySelection } from "./selection";

export function PadGrid({
  project,
  selection,
  pos,
  onPad,
  onEmpty,
  onMute,
  onScene,
}: {
  project: Project;
  selection: PlaySelection;
  pos: number;
  onPad: (pad: Pad) => void;
  onEmpty: (col: number, row: number) => void;
  onMute: (col: number) => void;
  onScene: (row: number) => void;
}) {
  return (
    <section aria-label="Performance pad grid" class="flex min-h-0 flex-1 flex-col gap-2">
      <div class="grid shrink-0 grid-cols-[repeat(8,minmax(0,1fr))_44px] gap-2">
        {COLUMNS.map((column) => {
          const channel = project.channels.find((item) => item.col === column.col);
          const muted = channel?.muted ?? false;
          const active = project.pads.some(
            (pad) => pad.col === column.col && selection.sounding.includes(pad.id),
          );
          const color = `var(--color-group-${column.group})`;
          return (
            <div
              key={column.col}
              class="group-head relative flex min-h-[84px] flex-col justify-between gap-1 rounded-sm border border-outline bg-surface px-2 py-1.5"
              style={`--pad-color:${color}`}
            >
              <span
                class="truncate font-label text-[12px] font-semibold uppercase tracking-wider"
                style={`color:${color}`}
                title={column.name}
              >
                {column.name}
              </span>
              <div class="flex items-center gap-1">
                <div class="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-background">
                  <div
                    class="h-full rounded-full transition-[width] duration-150"
                    style={`width:${active ? 40 + Math.round(pos * 60) : 6}%;background:${color}`}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Mute ${column.name}`}
                  aria-pressed={muted}
                  class={`flex h-14 w-14 shrink-0 items-center justify-center rounded-sm border font-label text-[12px] ${
                    muted
                      ? "border-current bg-surface-raised text-on-surface"
                      : "border-outline bg-surface-raised text-on-surface-dim"
                  }`}
                  onClick={() => onMute(column.col)}
                >
                  M
                </button>
              </div>
            </div>
          );
        })}
        <div class="flex items-center justify-center font-label text-[12px] uppercase text-on-surface-dim">
          SCN
        </div>
      </div>

      <div class="grid min-h-0 flex-1 grid-rows-6 gap-2">
        {project.scenes.map((scene) => (
          <div
            key={scene.id}
            class="grid min-h-0 grid-cols-[repeat(8,minmax(0,1fr))_44px] gap-2"
          >
            {COLUMNS.map((column) => {
              const pad = project.pads.find(
                (candidate) => candidate.col === column.col && candidate.row === scene.row,
              );
              return pad ? (
                <PadButton key={pad.id} pad={pad} selection={selection} pos={pos} onTap={onPad} />
              ) : (
                <EmptyPad
                  key={`empty-${column.col}-${scene.row}`}
                  onTap={() => onEmpty(column.col, scene.row)}
                />
              );
            })}
            <button
              type="button"
              class="scene-btn flex items-center justify-center rounded-sm border border-outline bg-surface-raised text-on-surface-dim transition-colors hover:border-primary hover:text-primary"
              data-active={isSceneActive(selection, project.pads, scene.row)}
              aria-label={`Launch scene ${scene.name}`}
              title={scene.name}
              onClick={() => onScene(scene.row)}
            >
              <Icon name="play" size={18} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
