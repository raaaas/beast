import { useCallback } from "preact/hooks";
import type { MutableRef } from "preact/hooks";
import type { PlayEngine } from "../../engine/engine";
import { updatePad as updatePadAction } from "../../state/projectActions";
import type { MonoModel, Pad, Project, Quantize } from "../../state/types";
import { tapPad as tapPadAction, type PlaySelection } from "../play/selection";

function nowCycle(engine: PlayEngine | null, clock: { cycle: number; pos: number }): number {
  return engine?.nowCycle() ?? clock.cycle + clock.pos;
}

/** Pad mutation + audition helpers, split out to keep useStudio small. */
export function useStudioPadActions({
  engine,
  ensureAudio,
  markRunning,
  flash,
  projectRef,
  selectionRef,
  clockRef,
  updateProjectState,
  updateSelection,
  applyProgram,
}: {
  engine: PlayEngine | null;
  ensureAudio: (resumePaused?: boolean) => Promise<void>;
  markRunning: () => void;
  flash: (text: string) => void;
  projectRef: MutableRef<Project>;
  selectionRef: MutableRef<PlaySelection>;
  clockRef: MutableRef<{ cycle: number; pos: number }>;
  updateProjectState: (project: Project) => void;
  updateSelection: (selection: PlaySelection) => void;
  applyProgram: (project: Project, selection: PlaySelection, at: Quantize) => void;
}) {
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
    [flash, projectRef, updateProjectState],
  );

  const setReduceMotion = useCallback(
    (reduceMotion: boolean) => updateProjectState({ ...projectRef.current, reduceMotion }),
    [projectRef, updateProjectState],
  );

  const audition = useCallback(
    (model: MonoModel, degree: number, midi?: number) => {
      void ensureAudio();
      void engine?.audition(model, degree, midi).catch((error: unknown) => {
        console.error("[BEAST] audition failed", error);
        flash("AUDITION FAILED — SEE CONSOLE");
      });
    },
    [engine, ensureAudio, flash],
  );

  const runPad = useCallback(
    (pad: Pad, code: string, at: Quantize, silent = false) => {
      const current = projectRef.current;
      const fresh = current.pads.find((candidate) => candidate.id === pad.id);
      if (!fresh) return;
      if (fresh.locked) {
        flash("PAD LOCKED — UNLOCK IT IN CODE");
        return;
      }
      markRunning();
      void ensureAudio(true);
      const nextProject = updatePadAction(current, pad.id, { code });
      let nextSelection = selectionRef.current;
      if (!nextSelection.target.includes(pad.id)) {
        nextSelection = tapPadAction(
          nextSelection,
          fresh,
          nextProject.pads,
          nowCycle(engine, clockRef.current),
        );
        updateSelection(nextSelection);
      }
      updateProjectState(nextProject);
      applyProgram(nextProject, nextSelection, at);
      if (!silent) flash(`RUN ${fresh.label} AT ${at.toUpperCase()}`);
    },
    [
      applyProgram, clockRef, engine, ensureAudio, flash, markRunning, projectRef,
      selectionRef, updateProjectState, updateSelection,
    ],
  );

  return { updatePad, setReduceMotion, audition, runPad };
}
