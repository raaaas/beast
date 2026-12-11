import { nextQuantizeCycle } from "../../engine/quantize";
import type { Pad, Quantize } from "../../state/types";

/**
 * Multi-pad selection state for the Play screen. Pure logic: no engine, no
 * audio, no timers. Users can select and layer as many pads as they want
 * simultaneously across any columns and rows without one pad blocking or
 * replacing another.
 */

export interface PendingChange {
  /** pad id, or `scene:<row>` for a row launch */
  padId: string;
  action: "start" | "stop";
  atCycle: number;
}

export interface PlaySelection {
  /** pad ids that are audible right now */
  sounding: readonly string[];
  /** pad ids that will become audible once all pending quantize points settle */
  target: readonly string[];
  /** latest pending change (kept for compatibility), or null if none pending */
  pending: PendingChange | null;
  /** all concurrent pending pad/scene changes */
  pendingList?: readonly PendingChange[];
}

export function emptySelection(): PlaySelection {
  return { sounding: [], target: [], pending: null, pendingList: [] };
}

function getPendingList(selection: PlaySelection): readonly PendingChange[] {
  if (selection.pendingList) return selection.pendingList;
  return selection.pending ? [selection.pending] : [];
}

function dedupe(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/**
 * Tap a pad. MULTI-SELECTION: tapping an idle pad adds it alongside every other
 * active/queued pad without stopping them. Tapping a playing pad stops only that
 * pad. Tapping a queued pad cancels only that pad's queued transition.
 */
export function tapPad(
  selection: PlaySelection,
  pad: Pad,
  _pads: readonly Pad[],
  nowCycle: number,
): PlaySelection {
  const pendingList = getPendingList(selection);
  const existingPending = pendingList.find((item) => item.padId === pad.id);

  // Tapping a pad that is waiting (start or stop) cancels only that pad's pending change.
  if (existingPending) {
    const nextPendingList = pendingList.filter((item) => item.padId !== pad.id);
    const isSounding = selection.sounding.includes(pad.id);
    const nextTarget = isSounding
      ? dedupe([...selection.target, pad.id])
      : selection.target.filter((id) => id !== pad.id);
    return {
      sounding: selection.sounding,
      target: nextTarget,
      pending: nextPendingList.at(-1) ?? null,
      pendingList: nextPendingList,
    };
  }

  const inTarget = selection.target.includes(pad.id);
  const atCycle = nextQuantizeCycle(nowCycle, pad.quantize);
  const immediate = pad.quantize === "now" || atCycle <= nowCycle;

  // Turn ON: layer this pad on top of any already sounding/targeted pads.
  if (!inTarget) {
    const nextTarget = dedupe([...selection.target, pad.id]);
    if (immediate) {
      const nextSounding = dedupe([...selection.sounding, pad.id]);
      return {
        sounding: nextSounding,
        target: nextTarget,
        pending: pendingList.at(-1) ?? null,
        pendingList,
      };
    }
    const change: PendingChange = { padId: pad.id, action: "start", atCycle };
    const nextPendingList = [...pendingList, change];
    return {
      sounding: selection.sounding,
      target: nextTarget,
      pending: change,
      pendingList: nextPendingList,
    };
  }

  // Turn OFF: stop only this pad, keeping all other active pads running.
  const nextTarget = selection.target.filter((id) => id !== pad.id);
  if (immediate) {
    const nextSounding = selection.sounding.filter((id) => id !== pad.id);
    return {
      sounding: nextSounding,
      target: nextTarget,
      pending: pendingList.at(-1) ?? null,
      pendingList,
    };
  }
  const change: PendingChange = { padId: pad.id, action: "stop", atCycle };
  const nextPendingList = [...pendingList, change];
  return {
    sounding: selection.sounding,
    target: nextTarget,
    pending: change,
    pendingList: nextPendingList,
  };
}

/** Launch a whole row (scene). Replaces the active set with that scene's pads. */
export function launchScene(
  selection: PlaySelection,
  pads: readonly Pad[],
  row: number,
  nowCycle: number,
  quantizeOverride?: Quantize,
): PlaySelection {
  const rowPads = pads
    .filter((pad) => pad.row === row)
    .sort((a, b) => a.col - b.col);
  const target = rowPads.map((pad) => pad.id);
  const quantize: Quantize =
    quantizeOverride ??
    (rowPads.length > 0 && rowPads.every((pad) => pad.quantize === "now") ? "now" : "cycle");
  const atCycle = nextQuantizeCycle(nowCycle, quantize);

  if (quantize === "now" || atCycle <= nowCycle) {
    return {
      sounding: target,
      target,
      pending: null,
      pendingList: [],
    };
  }

  const change: PendingChange = { padId: `scene:${row}`, action: "start", atCycle };
  return {
    sounding: selection.sounding,
    target,
    pending: change,
    pendingList: [change],
  };
}

/** Promote any pending changes whose quantize point has arrived. */
export function settleSelection(selection: PlaySelection, cycle: number): PlaySelection {
  const pendingList = getPendingList(selection);
  if (pendingList.length === 0) return selection;

  const due = pendingList.filter((item) => cycle >= item.atCycle);
  if (due.length === 0) return selection;

  const remaining = pendingList.filter((item) => cycle < item.atCycle);
  let nextSounding = [...selection.sounding];

  for (const item of due) {
    if (item.padId.startsWith("scene:")) {
      const remainingStartIds = new Set(
        remaining.filter((r) => r.action === "start").map((r) => r.padId),
      );
      nextSounding = selection.target.filter((id) => !remainingStartIds.has(id));
    } else if (item.action === "start") {
      if (selection.target.includes(item.padId) && !nextSounding.includes(item.padId)) {
        nextSounding.push(item.padId);
      }
    } else if (item.action === "stop") {
      if (!selection.target.includes(item.padId)) {
        nextSounding = nextSounding.filter((id) => id !== item.padId);
      }
    }
  }

  return {
    sounding: nextSounding,
    target: selection.target,
    pending: remaining.at(-1) ?? null,
    pendingList: remaining,
  };
}

/** Visual state for a pad, excluding transient press feedback (CSS :active). */
export function padPlayState(
  padId: string,
  selection: PlaySelection,
): "idle" | "queued" | "playing" {
  const pendingList = getPendingList(selection);
  if (pendingList.some((item) => item.padId === padId)) return "queued";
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
    getPendingList(selection).length === 0 &&
    rowIds.length > 0 &&
    rowIds.every((id) => selection.sounding.includes(id)) &&
    rowIds.length === selection.sounding.length
  );
}
