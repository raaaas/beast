import { useCallback, useRef, useState } from "preact/hooks";
import type { Quantize, VisualModel } from "../../../state/types";
import {
  commit,
  createHistory,
  redo as redoHistory,
  undo as undoHistory,
  type History,
} from "../../../engine/visual/history";
import { cloneModel, defaultPresetForGroup } from "../../../engine/visual/presets";
import { hashOfCode, toCode } from "../../../engine/visual/toCode";
import type { Studio } from "../../studio/useStudio";

export interface VisualPadApi {
  model: VisualModel;
  history: History<VisualModel>;
  latencyMs: number | null;
  cursor: number;
  setCursor: (cursor: number) => void;
  recMode: "step" | "live";
  setRecMode: (mode: "step" | "live") => void;
  scaleLock: boolean;
  setScaleLock: (locked: boolean) => void;
  applyModel: (next: VisualModel, at?: Quantize, push?: boolean) => void;
  undo: () => void;
  redo: () => void;
}

export function useVisualPad(padId: string, group: string, initial: VisualModel | undefined, studio: Studio): VisualPadApi {
  const [history, setHistory] = useState<History<VisualModel>>(() =>
    createHistory(cloneModel(initial ?? defaultPresetForGroup(group))),
  );
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [recMode, setRecMode] = useState<"step" | "live">("step");
  const [scaleLock, setScaleLock] = useState(true);
  const requestSeq = useRef(0);

  const applyModel = useCallback(
    (next: VisualModel, at: Quantize = "cycle", push = true) => {
      const pad = studio.project.pads.find((candidate) => candidate.id === padId);
      if (!pad) return;
      if (pad.locked) {
        studio.flash("PAD LOCKED — UNLOCK IT IN CODE");
        return;
      }
      const startedAt = performance.now();
      const code = toCode(next);
      const hash = hashOfCode(code);
      if (push) setHistory((current) => commit(current, next));
      const request = ++requestSeq.current;
      void studio.applyVisual(pad, next, code, hash, at, startedAt).then((ms) => {
        if (request === requestSeq.current) setLatencyMs(ms);
      });
    },
    [padId, studio],
  );

  const undo = useCallback(() => {
    const next = undoHistory(history);
    if (next === history) return;
    setHistory(next);
    applyModel(next.present, "cycle", false);
  }, [applyModel, history]);

  const redo = useCallback(() => {
    const next = redoHistory(history);
    if (next === history) return;
    setHistory(next);
    applyModel(next.present, "cycle", false);
  }, [applyModel, history]);

  return {
    model: history.present,
    history,
    latencyMs,
    cursor,
    setCursor,
    recMode,
    setRecMode,
    scaleLock,
    setScaleLock,
    applyModel,
    undo,
    redo,
  };
}
