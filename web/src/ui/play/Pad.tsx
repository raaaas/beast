import type { Pad } from "../../state/types";
import { Icon } from "./icons";
import { padPlayState, type PlaySelection } from "./selection";

export function PadButton({
  pad,
  selection,
  pos,
  onTap,
}: {
  pad: Pad;
  selection: PlaySelection;
  pos: number;
  onTap: (pad: Pad) => void;
}) {
  const state = padPlayState(pad.id, selection);
  const color = `var(--color-group-${pad.group})`;
  const progress = state === "playing" ? Math.round(pos * 100) : 0;

  return (
    <button
      type="button"
      class="play-pad"
      data-state={state}
      data-ai={pad.aiTouched && state !== "queued"}
      title={pad.code}
      aria-label={`${pad.label}, ${pad.group}, ${state}${pad.locked ? ", locked" : ""}`}
      style={`--pad-color:${color}`}
      onClick={() => onTap(pad)}
    >
      <span class="min-w-0 truncate pr-2 font-label text-[13px] font-semibold uppercase">
        {pad.label}
      </span>
      {pad.locked ? (
        <span class="absolute right-2 top-2 shrink-0" aria-label="Locked">
          <Icon name="lock" size={14} />
        </span>
      ) : pad.aiTouched ? (
        <span class="absolute right-2 top-2 shrink-0 text-[#0a0b10]" aria-label="AI touched">
          <Icon name="sparkle" size={14} />
        </span>
      ) : (
        <span class="pad-dot absolute right-2 top-2.5" aria-hidden="true" />
      )}

      {state === "queued" ? (
        <span class="font-label text-[12px] font-semibold uppercase tracking-wider">Queued</span>
      ) : (
        <span class="flex items-center gap-2">
          <span class="opacity-70">
            <Icon name={pad.mode === "oneshot" ? "bolt" : "repeat"} size={13} />
          </span>
          <span class="pad-progress flex-1">
            <span style={`width:${progress}%`} />
          </span>
        </span>
      )}
    </button>
  );
}

export function EmptyPad({ onTap }: { onTap: () => void }) {
  return (
    <button
      type="button"
      class="play-pad"
      data-empty="true"
      aria-label="Empty pad slot"
      style="--pad-color:var(--color-on-surface-dim)"
      onClick={onTap}
    >
      <span class="opacity-60">
        <Icon name="plus" size={22} />
      </span>
    </button>
  );
}
