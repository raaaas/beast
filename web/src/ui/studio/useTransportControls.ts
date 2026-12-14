import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { registerAudioEngine, stopAllAudioEngines } from "../../audio/coordinator";
import type { PlayEngine } from "../../engine/engine";
import type { Project } from "../../state/types";
import { emptySelection, type PlaySelection } from "../play/selection";
import { transportReducer, type TransportPhase } from "../play/transport";
import type { EngineStatus } from "../play/TransportBar";

/**
 * Transport phase, stop/pause/resume and the pad-tap auto-resume rule.
 * STOP clears pads; PAUSE leaves the selection intact.
 */
export function useTransportControls({
  engine,
  applyProgram,
  getProject,
  getSelection,
  setSelection,
  setStatus,
  flash,
}: {
  engine: PlayEngine | null;
  applyProgram: (project: Project, selection: PlaySelection, at: "now") => void;
  getProject: () => Project;
  getSelection: () => PlaySelection;
  setSelection: (selection: PlaySelection) => void;
  setStatus: (status: EngineStatus) => void;
  flash: (text: string) => void;
}): {
  transport: TransportPhase;
  transportRef: { current: TransportPhase };
  markRunning(): void;
  stop(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
} {
  const [transport, setTransport] = useState<TransportPhase>("stopped");
  const transportRef = useRef<TransportPhase>(transport);

  const update = useCallback((next: TransportPhase) => {
    transportRef.current = next;
    setTransport(next);
  }, []);

  const markRunning = useCallback(() => {
    update(transportReducer(transportRef.current, { type: "pad-tap" }));
  }, [update]);

  const stopSelf = useCallback(() => {
    setSelection(emptySelection());
    update("stopped");
    setStatus("idle");
    engine?.stop();
  }, [engine, setSelection, setStatus, update]);

  useEffect(() => {
    return registerAudioEngine("strudel", stopSelf);
  }, [stopSelf]);

  const stop = useCallback(() => {
    stopSelf();
    stopAllAudioEngines();
    flash("STOPPED");
  }, [flash, stopSelf]);

  const pause = useCallback(async () => {
    if (transportRef.current !== "running") return;
    await engine?.pause();
    update("paused");
    flash("PAUSED");
  }, [engine, flash, update]);

  const resume = useCallback(async () => {
    if (transportRef.current !== "paused") return;
    await engine?.resume();
    update("running");
    applyProgram(getProject(), getSelection(), "now");
    flash("RESUMED");
  }, [applyProgram, engine, flash, getProject, getSelection, update]);

  return { transport, transportRef, markRunning, stop, pause, resume };
}
