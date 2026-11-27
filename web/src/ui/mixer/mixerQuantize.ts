import type { Quantize } from "../../state/types";

/**
 * Mixer controls apply as soon as possible while a finger is on them and at the
 * next cycle boundary when the gesture ends. (Strudel itself still swaps whole
 * cycles; this is the contract we pass to Engine.apply.)
 */
export function mixerApplyMode(dragging: boolean): Quantize {
  return dragging ? "now" : "cycle";
}
