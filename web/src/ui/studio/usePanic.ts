import { useCallback } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { PlayEngine } from "../../engine/engine";
import type { Project } from "../../state/types";
import type { PlaySelection } from "../play/selection";
import type { EngineStatus } from "../play/TransportBar";

/** One-tap PANIC: cancel in-flight AI, fade one bar, hush, start the safe loop. */
export function usePanic({
  engine,
  ensureAudio,
  markRunning,
  flash,
  getProject,
  setSelection,
  setStatus,
  cancelInFlight,
}: {
  engine: PlayEngine | null;
  ensureAudio: (resumePaused?: boolean) => Promise<void>;
  markRunning: () => void;
  flash: (text: string) => void;
  getProject: () => Project;
  setSelection: (selection: PlaySelection) => void;
  setStatus: (status: EngineStatus) => void;
  cancelInFlight: () => void;
}): () => Promise<void> {
  return useCallback(async () => {
    cancelInFlight();
    markRunning();
    setStatus("panic");
    const current = getProject();
    const barSeconds = (60 / current.master.bpm) * 4;
    try {
      await ensureAudio(true);
      if (engine?.isReady()) {
        await engine.fadeOut(barSeconds).catch(() => undefined);
        engine.hush();
        engine.restoreMaster();
      }
    } catch (error) {
      console.error("[BEAST] panic fade failed", error);
    }

    const safeId = current.safeLoopPadId;
    const target = safeId && current.pads.some((pad) => pad.id === safeId) ? [safeId] : [];
    setSelection({ sounding: target, target, pending: null });
    let applied = true;
    if (engine?.isReady() && target.length > 0) {
      try {
        await engine.apply(composeProgram(current, target), "now");
      } catch (error) {
        applied = false;
        console.error("[BEAST] panic safe-loop apply failed", error);
      }
    }
    setStatus(applied ? "ready" : "error");
    flash(applied ? "PANIC — SAFE LOOP RUNNING" : "PANIC — SAFE LOOP FAILED, MUSIC KEPT RUNNING");
  }, [cancelInFlight, engine, ensureAudio, flash, getProject, markRunning, setSelection, setStatus]);
}
