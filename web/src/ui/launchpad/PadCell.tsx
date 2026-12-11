// One RGB grid pad. Pure presentation — press/tap/long-press decisions live in
// useLaunchpad (multi-touch safe, keyed by pointerId). touch-action:none in css.
import type { LPPad } from "../../launchpad/types";
import type { PadVisualState } from "./useLaunchpad";

const MODE_TAG: Record<LPPad["mode"], string> = {
  loop: "LOOP",
  oneshot: "1SHT",
  hold: "HOLD",
};

export function PadCell({
  pad,
  state,
  progress,
  onDown,
  onUp,
  onCancel,
}: {
  pad: LPPad;
  state: PadVisualState;
  progress: number;
  onDown: (index: number, pointerId: number) => void;
  onUp: (index: number, pointerId: number) => void;
  onCancel: (index: number, pointerId: number) => void;
}) {
  const empty = !pad.sampleId;
  const label = pad.label || (empty ? "" : `PAD ${pad.index + 1}`);

  return (
    <button
      type="button"
      class="lp-pad"
      data-state={state}
      data-empty={empty ? "true" : undefined}
      aria-label={`${label || `Pad ${pad.index + 1}`}, ${pad.mode}${empty ? ", empty" : `, ${state}`}`}
      style={`--pad-color:${empty ? "transparent" : pad.color}`}
      onPointerDown={(event) => {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* pointer already gone */
        }
        onDown(pad.index, event.pointerId);
      }}
      onPointerUp={(event) => onUp(pad.index, event.pointerId)}
      onPointerCancel={(event) => onCancel(pad.index, event.pointerId)}
      onKeyDown={(event) => {
        if (event.repeat) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onDown(pad.index, -1);
          onUp(pad.index, -1);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span class="lp-pad-label">{label}</span>
      {empty ? null : <span class="lp-pad-mode">{MODE_TAG[pad.mode]}</span>}
      <span class="lp-pad-progress" aria-hidden="true">
        <span style={`width:${Math.round(progress * 100)}%`} />
      </span>
    </button>
  );
}
