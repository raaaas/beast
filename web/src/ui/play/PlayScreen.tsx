import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { LatencySample, PlayEngine } from "../../engine/engine";
import { createDemoProject } from "../../state/demoProject";
import type { Master, Pad, Project } from "../../state/types";
import { MasterPanel } from "./MasterPanel";
import { NavRail } from "./NavRail";
import { PadGrid } from "./PadGrid";
import { TransportBar, type EngineStatus } from "./TransportBar";
import {
  emptySelection,
  launchScene,
  settleSelection,
  tapPad,
  type PlaySelection,
} from "./selection";
import "./play.css";

function nowCycleOf(engine: PlayEngine | null | undefined, clock: { cycle: number; pos: number }) {
  return engine?.nowCycle() ?? clock.cycle + clock.pos;
}

export function PlayScreen({ engine }: { engine?: PlayEngine | null }) {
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

  const updateProject = useCallback((next: Project) => {
    projectRef.current = next;
    setProject(next);
  }, []);

  const updateSelection = useCallback((next: PlaySelection) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const flash = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(null), 2600);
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
        flash("AUDIO INIT FAILED — see console");
      });
  }, [engine, flash]);

  const applyProgram = useCallback(
    (nextProject: Project, nextSelection: PlaySelection) => {
      if (!engine) return;
      const program = composeProgram(nextProject, nextSelection.target);
      void engine.apply(program, "now").catch((error: unknown) => {
        console.error("[BEAST] apply failed", error);
        flash("PROGRAM APPLY FAILED — music kept running");
      });
    },
    [engine, flash],
  );

  useEffect(() => {
    if (!engine) return;
    const offCycle = engine.onCycle((cycle, pos) => {
      clockRef.current = { cycle, pos };
      setClock((previous) =>
        previous.cycle === cycle && Math.abs(previous.pos - pos) < 0.01
          ? previous
          : { cycle, pos },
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

  function handlePad(pad: Pad) {
    void ensureAudio();
    engine?.markTap();
    let nextProject = projectRef.current;
    if (pad.aiTouched) {
      nextProject = {
        ...nextProject,
        pads: nextProject.pads.map((item) =>
          item.id === pad.id ? { ...item, aiTouched: false } : item,
        ),
      };
      updateProject(nextProject);
    }
    const nextSelection = tapPad(
      selectionRef.current,
      pad,
      nextProject.pads,
      nowCycleOf(engine, clockRef.current),
    );
    updateSelection(nextSelection);
    applyProgram(nextProject, nextSelection);
  }

  function handleScene(row: number) {
    void ensureAudio();
    engine?.markTap();
    const nextSelection = launchScene(
      selectionRef.current,
      projectRef.current.pads,
      row,
      nowCycleOf(engine, clockRef.current),
    );
    updateSelection(nextSelection);
    applyProgram(projectRef.current, nextSelection);
  }

  function handleMute(col: number) {
    const nextProject: Project = {
      ...projectRef.current,
      channels: projectRef.current.channels.map((channel) =>
        channel.col === col ? { ...channel, muted: !channel.muted } : channel,
      ),
    };
    updateProject(nextProject);
    applyProgram(nextProject, selectionRef.current);
  }

  function handleMaster(patch: Partial<Master>) {
    void ensureAudio();
    const nextProject: Project = {
      ...projectRef.current,
      master: { ...projectRef.current.master, ...patch },
    };
    updateProject(nextProject);
    applyProgram(nextProject, selectionRef.current);
  }

  function handleBpm(bpm: number) {
    void ensureAudio();
    const nextProject: Project = {
      ...projectRef.current,
      master: { ...projectRef.current.master, bpm },
    };
    updateProject(nextProject);
    engine?.setBpm(bpm);
  }

  function handleEmpty(col: number, row: number) {
    flash(`EMPTY PAD ${col + 1}:${row + 1} — CODE EDITOR ARRIVES IN M2`);
  }

  async function handlePanic() {
    setStatus("panic");
    await ensureAudio();
    const barSeconds = (60 / projectRef.current.master.bpm) * 4;
    if (engine?.isReady()) {
      await engine.fadeOut(barSeconds);
      engine.hush();
      engine.restoreMaster();
    }
    const nextProject = projectRef.current;
    const safeId = nextProject.safeLoopPadId;
    const target =
      safeId && nextProject.pads.some((pad) => pad.id === safeId) ? [safeId] : [];
    const nextSelection: PlaySelection = { sounding: target, target, pending: null };
    updateSelection(nextSelection);
    if (engine?.isReady() && target.length > 0) {
      await engine.apply(composeProgram(nextProject, target), "now");
    }
    setStatus("ready");
    flash("PANIC — SAFE LOOP RUNNING");
  }

  return (
    <div class="relative flex h-screen min-h-[640px] w-full flex-col overflow-hidden bg-background text-body text-on-surface">
      <TransportBar
        bpm={project.master.bpm}
        cycle={clock.cycle}
        pos={clock.pos}
        volume={project.master.volume}
        status={status}
        latencyMs={latencyMs}
        onBpm={handleBpm}
        onVolume={(volume) => handleMaster({ volume })}
        onPanic={() => void handlePanic()}
        onTouch={() => void ensureAudio()}
      />

      <div class="flex min-h-0 flex-1">
        <NavRail />
        <main class="flex min-h-0 flex-1 gap-4 p-4">
          <PadGrid
            project={project}
            selection={selection}
            pos={clock.pos}
            onPad={handlePad}
            onEmpty={handleEmpty}
            onMute={handleMute}
            onScene={handleScene}
          />
          <MasterPanel master={project.master} onMaster={handleMaster} />
        </main>
      </div>

      {message ? (
        <div class="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-outline bg-surface-raised px-4 py-2 font-label text-[12px] uppercase tracking-wider text-on-surface">
          {message}
        </div>
      ) : null}
    </div>
  );
}
