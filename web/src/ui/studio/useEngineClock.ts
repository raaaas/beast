import { useEffect } from "preact/hooks";
import type { MutableRef } from "preact/hooks";
import type { LatencySample, PlayEngine } from "../../engine/engine";
import { settleSelection, type PlaySelection } from "../play/selection";

/** Clock/latency subscription shared by the Studio. */
export function useEngineClock({
  engine,
  clockRef,
  selectionRef,
  setClock,
  setStatusReady,
  setLatency,
  updateSelection,
}: {
  engine: PlayEngine | null;
  clockRef: MutableRef<{ cycle: number; pos: number }>;
  selectionRef: MutableRef<PlaySelection>;
  setClock: (clock: { cycle: number; pos: number }) => void;
  setStatusReady: () => void;
  setLatency: (latency: number) => void;
  updateSelection: (selection: PlaySelection) => void;
}): void {
  useEffect(() => {
    if (!engine) return;
    const offCycle = engine.onCycle((cycle, pos) => {
      const previous = clockRef.current;
      clockRef.current = { cycle, pos };
      if (previous.cycle !== cycle || Math.abs(previous.pos - pos) >= 0.01) setClock({ cycle, pos });
      const settled = settleSelection(selectionRef.current, cycle + pos);
      if (settled !== selectionRef.current) updateSelection(settled);
    });
    const offLatency = engine.onLatency((sample: LatencySample) => {
      setLatency(sample.audibleMs);
      setStatusReady();
    });
    return () => {
      offCycle();
      offLatency();
    };
  }, [clockRef, engine, selectionRef, setClock, setLatency, setStatusReady, updateSelection]);
}
