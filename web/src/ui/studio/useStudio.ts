import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { PlayEngine } from "../../engine/engine";
import { createDemoProject } from "../../state/demoProject";
import type { ProjectStore, StoredProject } from "../../state/projectStore";
import type { PadPlacement } from "../../lib/placement";
import type { Channel, Master, MonoModel, Pad, Project, Quantize, VisualModel } from "../../state/types";
import { emptySelection, type PlaySelection } from "../play/selection";
import type { EngineStatus } from "../play/TransportBar";
import type { TransportPhase } from "../play/transport";
import { useMixerActions } from "./useMixerActions";
import { usePanic } from "./usePanic";
import { usePerformance } from "./usePerformance";
import { useVisualActions } from "./useVisualActions";
import { useProjectLibrary } from "./useProjectLibrary";
import { useAutosave } from "./useAutosave";
import { useEngineClock } from "./useEngineClock";
import { useStudioPadActions } from "./useStudioPadActions";
import { useTransportControls } from "./useTransportControls";

export interface Studio {
  engine: PlayEngine | null;
  project: Project;
  selection: PlaySelection;
  clock: { cycle: number; pos: number };
  status: EngineStatus;
  latencyMs: number | null;
  message: string | null;
  store: ProjectStore;
  savedSets: StoredProject[];
  recoveryNotice: string | null;

  ensureAudio(resumePaused?: boolean): Promise<void>;
  flash(text: string): void;
  tapPad(pad: Pad): void;
  launchScene(row: number): void;
  panic(): Promise<void>;
  updateChannel(col: number, patch: Partial<Channel>, at: Quantize): void;
  updateMaster(patch: Partial<Master>, at: Quantize): void;
  setBpm(bpm: number): void;
  setReduceMotion(reduceMotion: boolean): void;
  transport: TransportPhase;
  stop(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  importPads(pads: Pad[]): PadPlacement[];
  updatePad(padId: string, patch: Partial<Pad>): void;
  runPad(pad: Pad, code: string, at: Quantize, silent?: boolean): void;
  applyVisual(
    pad: Pad,
    model: VisualModel,
    code: string,
    hash: string,
    at: Quantize,
    startedAt: number,
  ): Promise<number>;
  audition(model: MonoModel, degree: number, midi?: number): void;
  registerPanicHandler(handler: () => void): () => void;

  refreshSaved(): Promise<void>;
  saveProject(name: string): Promise<void>;
  loadProject(id: string): Promise<void>;
  newProject(): void;
  importProject(json: string): boolean;
}

function nowCycleOf(engine: PlayEngine | null, clock: { cycle: number; pos: number }): number {
  return engine?.nowCycle() ?? clock.cycle + clock.pos;
}

export function useStudio(engine: PlayEngine | null, storeArg?: ProjectStore): Studio {
  const [project, setProject] = useState<Project>(() => createDemoProject());
  const [selection, setSelection] = useState<PlaySelection>(emptySelection);
  const [clock, setClock] = useState({ cycle: 0, pos: 0 });
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const projectRef = useRef(project);
  const selectionRef = useRef(selection);
  const clockRef = useRef(clock);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panicHandlers = useRef(new Set<() => void>());

  const flash = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(null), 3000);
  }, []);

  const updateProjectState = useCallback((next: Project) => {
    projectRef.current = next;
    setProject(next);
  }, []);

  const updateSelection = useCallback((next: PlaySelection) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const registerPanicHandler = useCallback((handler: () => void) => {
    panicHandlers.current.add(handler);
    return () => panicHandlers.current.delete(handler);
  }, []);

  const ensureAudio = useCallback((resumePaused = false): Promise<void> => {
    if (!engine) return Promise.resolve();
    if (engine.isReady()) {
      setStatus((current) => (current === "idle" ? "ready" : current));
      const ready = resumePaused
        ? engine.resume()
        : (engine.ensureRunning?.() ?? Promise.resolve());
      return ready.catch((error: unknown) => {
        console.warn("[BEAST] audio resume failed", error);
      });
    }
    return engine
      .init()
      .then(() => {
        engine.setBpm(projectRef.current.master.bpm);
        setStatus((current) => (current === "panic" ? current : "ready"));
      })
      .catch((error: unknown) => {
        console.error("[BEAST] audio init failed", error);
        flash("AUDIO INIT FAILED — SEE CONSOLE");
      });
  }, [engine, flash]);

  const applyProgram = useCallback(
    (nextProject: Project, nextSelection: PlaySelection, at: Quantize) => {
      if (!engine) return;
      const program = composeProgram(nextProject, nextSelection.target);
      void engine
        .apply(program, at)
        .then(() => {
          setStatus((current) => (current === "panic" ? current : "ready"));
        })
        .catch((error: unknown) => {
          setStatus("error");
          console.error("[BEAST] apply failed", error);
          flash("PROGRAM APPLY FAILED — MUSIC KEPT RUNNING");
        });
    },
    [engine, flash],
  );

  const replaceProject = useCallback(
    (next: Project, apply: boolean) => {
      updateProjectState(next);
      engine?.setBpm(next.master.bpm);
      if (apply) applyProgram(next, selectionRef.current, "cycle");
    },
    [applyProgram, engine, updateProjectState],
  );

  const getProject = useCallback(() => projectRef.current, []);
  const hydrateProject = useCallback((next: Project) => {
    projectRef.current = next;
    setProject(next);
  }, []);
  const replaceProjectAndApply = useCallback(
    (next: Project) => replaceProject(next, true),
    [replaceProject],
  );
  const library = useProjectLibrary({
    storeArg,
    getProject,
    hydrateProject,
    replaceProject: replaceProjectAndApply,
    flash,
  });
  useAutosave({
    project,
    hydrated: library.hydrated,
    save: library.autosave,
    flush: library.flushAutosave,
  });
  const getNow = useCallback(
    () => nowCycleOf(engine, clockRef.current),
    [engine],
  );
  const transportControls = useTransportControls({
    engine,
    applyProgram,
    getProject,
    getSelection: () => selectionRef.current,
    setSelection: updateSelection,
    setStatus,
    flash,
  });
  const cancelInFlight = useCallback(() => {
    for (const handler of panicHandlers.current) handler();
  }, []);
  const { tapPad, launchScene } = usePerformance({
    engine,
    ensureAudio,
    markRunning: transportControls.markRunning,
    applyProgram,
    getProject,
    getSelection: () => selectionRef.current,
    setProject: updateProjectState,
    setSelection: updateSelection,
    getNow,
  });
  const panic = usePanic({
    engine,
    ensureAudio,
    markRunning: transportControls.markRunning,
    flash,
    getProject,
    setSelection: updateSelection,
    setStatus,
    cancelInFlight,
  });
  const { updateChannel, updateMaster, setBpm, importPads } = useMixerActions({
    engine,
    ensureAudio,
    applyProgram,
    getProject,
    getSelection: () => selectionRef.current,
    setProject: updateProjectState,
  });
  const { applyVisual } = useVisualActions({
    engine,
    ensureAudio,
    applyProgram,
    getProject,
    getSelection: () => selectionRef.current,
    setProject: updateProjectState,
    setSelection: updateSelection,
    getNow,
    flash,
  });
  const markReady = useCallback(() => setStatus((s) => (s === "idle" ? "ready" : s)), []);
  useEngineClock({
    engine,
    clockRef,
    selectionRef,
    setClock,
    setStatusReady: markReady,
    setLatency: setLatencyMs,
    updateSelection,
  });
  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    [],
  );
  const { updatePad, setReduceMotion, audition, runPad } = useStudioPadActions({
    engine,
    ensureAudio,
    markRunning: transportControls.markRunning,
    flash,
    projectRef,
    selectionRef,
    clockRef,
    updateProjectState,
    updateSelection,
    applyProgram,
  });

  return {
    engine,
    project,
    selection,
    clock,
    status,
    latencyMs,
    message,
    store: library.store,
    savedSets: library.savedSets,
    recoveryNotice: library.recoveryNotice,
    ensureAudio,
    flash,
    tapPad,
    launchScene,
    panic,
    updateChannel,
    updateMaster,
    setBpm,
    setReduceMotion,
    transport: transportControls.transport,
    stop: transportControls.stop,
    pause: transportControls.pause,
    resume: transportControls.resume,
    importPads,
    updatePad,
    runPad,
    applyVisual,
    audition,
    registerPanicHandler,
    refreshSaved: library.refreshSaved,
    saveProject: library.saveProject,
    loadProject: library.loadProject,
    newProject: library.newProject,
    importProject: library.importProject,
  };
}
