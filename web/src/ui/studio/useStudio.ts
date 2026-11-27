import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { LatencySample, PlayEngine } from "../../engine/engine";
import { createDemoProject } from "../../state/demoProject";
import {
  updateBpm,
  updateChannel as updateChannelAction,
  updateMaster as updateMasterAction,
  updatePad as updatePadAction,
} from "../../state/projectActions";
import type { ProjectStore, StoredProject } from "../../state/projectStore";
import type { Channel, Master, Pad, Project, Quantize } from "../../state/types";
import { emptySelection, settleSelection, tapPad as tapPadAction, type PlaySelection } from "../play/selection";
import type { EngineStatus } from "../play/TransportBar";
import { usePanic } from "./usePanic";
import { usePerformance } from "./usePerformance";
import { useProjectLibrary } from "./useProjectLibrary";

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

  ensureAudio(): Promise<void>;
  flash(text: string): void;
  tapPad(pad: Pad): void;
  launchScene(row: number): void;
  panic(): Promise<void>;
  updateChannel(col: number, patch: Partial<Channel>, at: Quantize): void;
  updateMaster(patch: Partial<Master>, at: Quantize): void;
  setBpm(bpm: number): void;
  updatePad(padId: string, patch: Partial<Pad>): void;
  runPad(pad: Pad, code: string, at: Quantize): void;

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

  const ensureAudio = useCallback((): Promise<void> => {
    if (!engine) return Promise.resolve();
    if (engine.isReady()) {
      setStatus((current) => (current === "idle" ? "ready" : current));
      return Promise.resolve();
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
  const getNow = useCallback(
    () => nowCycleOf(engine, clockRef.current),
    [engine],
  );
  const { tapPad, launchScene } = usePerformance({
    engine,
    ensureAudio,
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
    flash,
    getProject,
    setSelection: updateSelection,
    setStatus,
  });

  useEffect(() => {
    if (!engine) return;
    const offCycle = engine.onCycle((cycle, pos) => {
      clockRef.current = { cycle, pos };
      setClock((previous) =>
        previous.cycle === cycle && Math.abs(previous.pos - pos) < 0.01 ? previous : { cycle, pos },
      );
      const settled = settleSelection(selectionRef.current, cycle);
      if (settled !== selectionRef.current) updateSelection(settled);
    });
    const offLatency = engine.onLatency((sample: LatencySample) => {
      setLatencyMs(sample.audibleMs);
      setStatus((current) => (current === "idle" ? "ready" : current));
    });
    return () => {
      offCycle();
      offLatency();
    };
  }, [engine, updateSelection]);

  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    [],
  );

  const updateChannel = useCallback(
    (col: number, patch: Partial<Channel>, at: Quantize) => {
      void ensureAudio();
      const next = updateChannelAction(projectRef.current, col, patch);
      updateProjectState(next);
      applyProgram(next, selectionRef.current, at);
    },
    [applyProgram, ensureAudio, updateProjectState],
  );

  const updateMaster = useCallback(
    (patch: Partial<Master>, at: Quantize) => {
      void ensureAudio();
      const next = updateMasterAction(projectRef.current, patch);
      updateProjectState(next);
      applyProgram(next, selectionRef.current, at);
    },
    [applyProgram, ensureAudio, updateProjectState],
  );

  const setBpm = useCallback(
    (bpm: number) => {
      void ensureAudio();
      const next = updateBpm(projectRef.current, bpm);
      updateProjectState(next);
      engine?.setBpm(next.master.bpm);
    },
    [engine, ensureAudio, updateProjectState],
  );

  const updatePad = useCallback(
    (padId: string, patch: Partial<Pad>) => {
      const pad = projectRef.current.pads.find((candidate) => candidate.id === padId);
      if (!pad) return;
      if (pad.locked && patch.locked === undefined) {
        flash("PAD LOCKED — UNLOCK IT IN CODE");
        return;
      }
      updateProjectState(updatePadAction(projectRef.current, padId, patch));
    },
    [flash, updateProjectState],
  );

  const runPad = useCallback(
    (pad: Pad, code: string, at: Quantize) => {
      const current = projectRef.current;
      const fresh = current.pads.find((candidate) => candidate.id === pad.id);
      if (!fresh) return;
      if (fresh.locked) {
        flash("PAD LOCKED — UNLOCK IT IN CODE");
        return;
      }
      void ensureAudio();
      const nextProject = updatePadAction(current, pad.id, { code });
      let nextSelection = selectionRef.current;
      // Running a pad should be audible; it joins its column if not already live.
      if (!nextSelection.target.includes(pad.id)) {
        nextSelection = tapPadAction(
          nextSelection,
          fresh,
          nextProject.pads,
          nowCycleOf(engine, clockRef.current),
        );
        updateSelection(nextSelection);
      }
      updateProjectState(nextProject);
      applyProgram(nextProject, nextSelection, at);
      flash(`RUN ${fresh.label} AT ${at.toUpperCase()}`);
    },
    [applyProgram, engine, ensureAudio, flash, updateProjectState, updateSelection],
  );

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
    ensureAudio,
    flash,
    tapPad,
    launchScene,
    panic,
    updateChannel,
    updateMaster,
    setBpm,
    updatePad,
    runPad,
    refreshSaved: library.refreshSaved,
    saveProject: library.saveProject,
    loadProject: library.loadProject,
    newProject: library.newProject,
    importProject: library.importProject,
  };
}
