import { useCallback } from "preact/hooks";
import type { PlayEngine } from "../../engine/engine";
import {
  updateBpm,
  updateChannel as updateChannelAction,
  updateMaster as updateMasterAction,
} from "../../state/projectActions";
import type { Channel, Master, Pad, Project, Quantize } from "../../state/types";
import type { PlaySelection } from "../play/selection";

export function useMixerActions({
  engine,
  ensureAudio,
  applyProgram,
  getProject,
  getSelection,
  setProject,
}: {
  engine: PlayEngine | null;
  ensureAudio: () => Promise<void>;
  applyProgram: (project: Project, selection: PlaySelection, at: Quantize) => void;
  getProject: () => Project;
  getSelection: () => PlaySelection;
  setProject: (project: Project) => void;
}) {
  const updateChannel = useCallback(
    (col: number, patch: Partial<Channel>, at: Quantize) => {
      void ensureAudio();
      const next = updateChannelAction(getProject(), col, patch);
      setProject(next);
      applyProgram(next, getSelection(), at);
    },
    [applyProgram, ensureAudio, getProject, getSelection, setProject],
  );

  const updateMaster = useCallback(
    (patch: Partial<Master>, at: Quantize) => {
      void ensureAudio();
      const next = updateMasterAction(getProject(), patch);
      setProject(next);
      applyProgram(next, getSelection(), at);
    },
    [applyProgram, ensureAudio, getProject, getSelection, setProject],
  );

  const setBpm = useCallback(
    (bpm: number) => {
      void ensureAudio();
      const next = updateBpm(getProject(), bpm);
      setProject(next);
      engine?.setBpm(next.master.bpm);
    },
    [engine, ensureAudio, getProject, setProject],
  );

  const importPads = useCallback(
    (incoming: Pad[]) => {
      const project = getProject();
      const bySlot = new Map(project.pads.map((pad) => [`${pad.col}:${pad.row}`, pad]));
      for (const pad of incoming) bySlot.set(`${pad.col}:${pad.row}`, pad);
      setProject({ ...project, pads: [...bySlot.values()] });
    },
    [getProject, setProject],
  );

  return { updateChannel, updateMaster, setBpm, importPads };
}
