import { useEffect, useRef, useState } from "preact/hooks";
import { AiController, type AiState } from "../../ai/controller";
import type { PatternModel } from "../../ai/model";
import type { Studio } from "../studio/useStudio";

export function useAiController(
  studio: Studio,
  model: PatternModel,
): { controller: AiController; state: AiState } {
  const studioRef = useRef(studio);
  studioRef.current = studio;
  const controllerRef = useRef<AiController | null>(null);

  if (!controllerRef.current) {
    controllerRef.current = new AiController(
      {
        getProject: () => studioRef.current.project,
        getActivePadIds: () => studioRef.current.selection.target,
        nowCycle: () =>
          studioRef.current.engine?.nowCycle() ??
          studioRef.current.clock.cycle + studioRef.current.clock.pos,
        validate: (code) => {
          const engine = studioRef.current.engine;
          return engine
            ? engine.validate(code)
            : Promise.resolve({ ok: false, error: "engine offline" });
        },
        applyCode: (pad, code, at) => {
          const current = studioRef.current.project.pads.find((item) => item.id === pad.id);
          if (!current || current.locked) return false;
          studioRef.current.runPad(current, code, at, true);
          return true;
        },
        lockPad: (padId) => studioRef.current.updatePad(padId, { locked: true }),
      },
      model,
    );
  }
  const controller = controllerRef.current;
  const [state, setState] = useState<AiState>(() => controller.getState());

  useEffect(() => {
    controller.setModel(model);
  }, [controller, model]);

  useEffect(() => controller.subscribe(setState), [controller]);

  useEffect(
    () => studio.registerPanicHandler(() => controller.cancel()),
    [controller, studio.registerPanicHandler],
  );

  useEffect(() => {
    const engine = studio.engine;
    if (!engine) return;
    return engine.onCycle((cycle) => {
      void controller.tick(cycle);
    });
  }, [controller, studio.engine]);

  return { controller, state };
}
