import { useCallback } from "preact/hooks";
import type { PlayEngine } from "../../engine/engine";
import { updatePad as updatePadAction } from "../../state/projectActions";
import type { Pad, Project } from "../../state/types";
import { launchScene as launchSceneAction, tapPad as tapPadAction, type PlaySelection } from "../play/selection";

export function usePerformance({
  engine,
  ensureAudio,
  markRunning,
  applyProgram,
  getProject,
  getSelection,
  setProject,
  setSelection,
  getNow,
}: {
  engine: PlayEngine | null;
  ensureAudio: (resumePaused?: boolean) => Promise<void>;
  markRunning: () => void;
  applyProgram: (project: Project, selection: PlaySelection, at: "now") => void;
  getProject: () => Project;
  getSelection: () => PlaySelection;
  setProject: (project: Project) => void;
  setSelection: (selection: PlaySelection) => void;
  getNow: () => number;
}) {
  const tapPad = useCallback(
    (pad: Pad) => {
      markRunning();
      void ensureAudio(true);
      engine?.markTap();
      let nextProject = getProject();
      if (pad.aiTouched) {
        nextProject = updatePadAction(nextProject, pad.id, { aiTouched: false });
        setProject(nextProject);
      }
      const nextSelection = tapPadAction(getSelection(), pad, nextProject.pads, getNow());
      setSelection(nextSelection);
      applyProgram(nextProject, nextSelection, "now");
    },
    [
      applyProgram, engine, ensureAudio, getNow, getProject, getSelection, markRunning,
      setProject, setSelection,
    ],
  );

  const launchScene = useCallback(
    (row: number) => {
      markRunning();
      void ensureAudio(true);
      engine?.markTap();
      const project = getProject();
      const nextSelection = launchSceneAction(getSelection(), project.pads, row, getNow());
      setSelection(nextSelection);
      applyProgram(project, nextSelection, "now");
    },
    [applyProgram, engine, ensureAudio, getNow, getProject, getSelection, markRunning, setSelection],
  );

  return { tapPad, launchScene };
}
