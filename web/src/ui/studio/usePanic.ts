import { useCallback } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { PlayEngine } from "../../engine/engine";
import type { Project } from "../../state/types";
import type { PlaySelection } from "../play/selection";
import type { EngineStatus } from "../play/TransportBar";

export function usePanic({
  engine,
  ensureAudio,
  flash,
  getProject,
  setSelection,
  setStatus,
}: {
  engine: PlayEngine | null;
  ensureAudio: () => Promise<void>;
  flash: (text: string) => void;
  getProject: () => Project;
  setSelection: (selection: PlaySelection) => void;
  setStatus: (status: EngineStatus) => void;
}): () => Promise<void> {
  return useCallback(async () => {
    setStatus("panic");
    await ensureAudio();
    const barSeconds = (60 / getProject().master.bpm) * 4;
    if (engine?.isReady()) {
      await engine.fadeOut(barSeconds);
      engine.hush();
      engine.restoreMaster();
    }
    const current = getProject();
    const safeId = current.safeLoopPadId;
    const target = safeId && current.pads.some((pad) => pad.id === safeId) ? [safeId] : [];
    const nextSelection: PlaySelection = { sounding: target, target, pending: null };
    setSelection(nextSelection);
    if (engine?.isReady() && target.length > 0) {
      await engine.apply(composeProgram(current, target), "now");
    }
    setStatus("ready");
    flash("PANIC — SAFE LOOP RUNNING");
  }, [engine, ensureAudio, flash, getProject, setSelection, setStatus]);
}
