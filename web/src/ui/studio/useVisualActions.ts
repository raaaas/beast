import { useCallback } from "preact/hooks";
import { composeProgram } from "../../engine/composer";
import type { PlayEngine } from "../../engine/engine";
import { updatePad as updatePadAction } from "../../state/projectActions";
import type { Pad, Project, Quantize, VisualModel } from "../../state/types";
import { tapPad as tapPadAction, type PlaySelection } from "../play/selection";

export function useVisualActions({
  engine,
  ensureAudio,
  applyProgram,
  getProject,
  getSelection,
  setProject,
  setSelection,
  getNow,
  flash,
}: {
  engine: PlayEngine | null;
  ensureAudio: () => Promise<void>;
  applyProgram: (project: Project, selection: PlaySelection, at: Quantize) => void;
  getProject: () => Project;
  getSelection: () => PlaySelection;
  setProject: (project: Project) => void;
  setSelection: (selection: PlaySelection) => void;
  getNow: () => number;
  flash: (text: string) => void;
}) {
  const applyVisual = useCallback(
    (
      pad: Pad,
      model: VisualModel,
      code: string,
      hash: string,
      at: Quantize,
      startedAt: number,
    ): Promise<number> => {
      const current = getProject();
      const fresh = current.pads.find((candidate) => candidate.id === pad.id);
      if (!fresh) return Promise.resolve(0);
      if (fresh.locked) {
        flash("PAD LOCKED — UNLOCK IT IN CODE");
        return Promise.resolve(0);
      }
      void ensureAudio();
      const nextProject = updatePadAction(current, pad.id, {
        code,
        visual: model,
        visualHash: hash,
        source: "visual",
      });
      let nextSelection = getSelection();
      if (!nextSelection.target.includes(pad.id)) {
        nextSelection = tapPadAction(nextSelection, fresh, nextProject.pads, getNow());
        setSelection(nextSelection);
      }
      setProject(nextProject);

      const log = (ms: number) => {
        console.log(`[BEAST visual] edit→apply ${ms.toFixed(0)} ms (quantize ${at})`);
        return ms;
      };
      if (!engine) {
        applyProgram(nextProject, nextSelection, at);
        return Promise.resolve(log(performance.now() - startedAt));
      }
      const program = composeProgram(nextProject, nextSelection.target);
      return engine
        .apply(program, at)
        .then(() => log(performance.now() - startedAt))
        .catch((error: unknown) => {
          console.error("[BEAST visual] apply failed", error);
          flash("VISUAL APPLY FAILED — MUSIC KEPT RUNNING");
          return performance.now() - startedAt;
        });
    },
    [applyProgram, engine, ensureAudio, flash, getNow, getProject, getSelection, setProject, setSelection],
  );

  return { applyVisual };
}
