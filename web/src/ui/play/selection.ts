import { nextQuantizeCycle } from "../../engine/quantize";
import type { Pad } from "../../state/types";

/**
 * Quantized selection state for the Play screen. Pure logic: no engine, no
 * audio, no timers. The UI calls tapPad()/launchScene() on gesture, applies the
 * `target` program, and calls settleSelection() from the engine clock.
 */

export interface PendingChange {
  /** pad id, or `scene:<row>` for a row launch */
  padId: string;
  action: "start" | "stop";
  atCycle: number;
}

export interface PlaySelection {
  /** pad ids that are audible right now (last settled program) */
  sounding: readonly string[];
  /** pad ids that will become audible at the pending quantize point */
  target: readonly string[];
  pending: PendingChange | null;
}

export function emptySelection(): PlaySelection {
  return { sounding: [], target: [], pending: null };
}

/**
 * Tap a pad. Only one pad per column plays (exclusive columns, spec section 4).
 * Tapping the pad that is already queued cancels the queued change.
 */
export function tapPad(
  selection: PlaySelection,
  pad: Pad,
  pads: readonly Pad[],
  nowCycle: number,
): PlaySelection {
  const inTarget = selection.target.includes(pad.id);
  const isSounding = selection.sounding.includes(pad.id);

  // Tapping the pad that is waiting (start or stop) cancels the pending change.
  if (selection.pending?.padId === pad.id) {
    return { ...selection, target: selection.sounding, pending: null };
  }
  // Tapping a currently sounding pad that a pending change would replace also
  // cancels that pending change instead of queuing a second one.
  if (!inTarget && isSounding) {
    return { ...selection, target: selection.sounding, pending: null };
  }
  if (!inTarget) {
    const sameColumn = new Set(pads.filter((p) => p.col === pad.col).map((p) => p.id));
    const target = [...selection.target.filter((id) => !sameColumn.has(id)), pad.id];
    return {
      ...selection,
      target,
      pending: { padId: pad.id, action: "start", atCycle: nextQuantizeCycle(nowCycle, pad.quantize) },
    };
  }

  const target = selection.target.filter((id) => id !== pad.id);
  return {
    ...selection,
    target,
    pending: { padId: pad.id, action: "stop", atCycle: nextQuantizeCycle(nowCycle, pad.quantize) },
  };
}

/** Launch a whole row (scene). Replaces the set of active pads. */
export function launchScene(
  selection: PlaySelection,
  pads: readonly Pad[],
  row: number,
  nowCycle: number,
): PlaySelection {
  const target = pads
    .filter((pad) => pad.row === row)
    .sort((a, b) => a.col - b.col)
    .map((pad) => pad.id);
  return {
    ...selection,
    target,
    pending: { padId: `scene:${row}`, action: "start", atCycle: nextQuantizeCycle(nowCycle, "cycle") },
  };
}

/** Promote the target to sounding once the quantize point has arrived. */
export function settleSelection(selection: PlaySelection, cycle: number): PlaySelection {
  if (!selection.pending || cycle < selection.pending.atCycle) return selection;
  return { sounding: selection.target, target: selection.target, pending: null };
}

/** Visual state for a pad, excluding transient press feedback (CSS :active). */
export function padPlayState(
  padId: string,
  selection: PlaySelection,
): "idle" | "queued" | "playing" {
  if (selection.pending?.padId === padId) return "queued";
  return selection.sounding.includes(padId) ? "playing" : "idle";
}

/** True when the row's set of pads is exactly the current sounding selection. */
export function isSceneActive(
  selection: PlaySelection,
  pads: readonly Pad[],
  row: number,
): boolean {
  const rowIds = pads.filter((pad) => pad.row === row).map((pad) => pad.id);
  return (
    !selection.pending &&
    rowIds.length > 0 &&
    rowIds.every((id) => selection.sounding.includes(id)) &&
    rowIds.length === selection.sounding.length
  );
}
