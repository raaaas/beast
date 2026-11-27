import { act, cleanup, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiController } from "../src/ai/controller";
import type { PatternModel } from "../src/ai/model";
import type { LatencySample, PlayEngine } from "../src/engine/engine";
import { createDemoProject } from "../src/state/demoProject";
import type { Studio } from "../src/ui/studio/useStudio";
import { usePanic } from "../src/ui/studio/usePanic";
import { useAiController } from "../src/ui/ai/useAiController";

afterEach(cleanup);

class FakeEngine implements PlayEngine {
  faded = 0;
  hushed = 0;
  stopped = 0;
  calls: string[] = [];
  failApply = false;
  async init(): Promise<void> {}
  setBpm(): void {}
  async apply(program: string): Promise<void> {
    if (this.failApply) throw new Error("safe loop failed");
    this.calls.push(program);
  }
  hush(): void {
    this.hushed++;
  }
  stop(): void {
    this.stopped++;
  }
  async pause(): Promise<void> {}
  async resume(): Promise<void> {}
  async validate() {
    return { ok: true };
  }
  onCycle(): () => void {
    return () => {};
  }
  async loadSamples(): Promise<void> {}
  isReady(): boolean {
    return true;
  }
  nowCycle(): number {
    return 4;
  }
  markTap(): void {}
  lastLatency(): LatencySample | null {
    return null;
  }
  onLatency(): () => void {
    return () => {};
  }
  async fadeOut(): Promise<void> {
    this.faded++;
  }
  restoreMaster(): void {}
  async audition(): Promise<void> {}
  async ensureRunning(): Promise<void> {}
  dispose(): void {}
}

function PanicProbe({ engine, cancel }: { engine: PlayEngine; cancel: () => void }) {
  const panic = usePanic({
    engine,
    ensureAudio: async () => {},
    flash: () => {},
    getProject: createDemoProject,
    setSelection: () => {},
    setStatus: () => {},
    markRunning: () => {},
    cancelInFlight: cancel,
  });
  return <button type="button" onClick={() => void panic()}>PANIC</button>;
}

class SlowModel implements PatternModel {
  cancelled = false;
  async *generate(): AsyncIterable<string> {
    await new Promise((resolve) => setTimeout(resolve, 40));
    yield '```\ns("sbd*4")\n```';
  }
  cancel(): void {
    this.cancelled = true;
  }
  info() {
    return { name: "slow", ready: true };
  }
}

function AiProbe({
  studio,
  onController,
}: {
  studio: Studio;
  onController: (controller: AiController) => void;
}) {
  const { controller } = useAiController(studio, controllerModel);
  onController(controller);
  return null;
}

let controllerModel: SlowModel;

function fakeStudio(handler: (fn: () => void) => () => void): Studio {
  const project = createDemoProject();
  return {
    project,
    selection: { sounding: [], target: [], pending: null },
    engine: null,
    clock: { cycle: 0, pos: 0 },
    registerPanicHandler: handler,
    updatePad: () => {},
    runPad: () => {},
  } as unknown as Studio;
}

describe("PANIC hardening", () => {
  it("cancels in-flight work before fading and hushing", async () => {
    const engine = new FakeEngine();
    const cancel = vi.fn();
    render(<PanicProbe engine={engine} cancel={cancel} />);
    screen.getByRole("button", { name: "PANIC" }).click();
    await waitFor(() => expect(engine.hushed).toBe(1));
    expect(cancel).toHaveBeenCalled();
    expect(engine.faded).toBe(1);
  });

  it("survives a safe-loop apply failure without throwing", async () => {
    const engine = new FakeEngine();
    engine.failApply = true;
    render(<PanicProbe engine={engine} cancel={() => {}} />);
    screen.getByRole("button", { name: "PANIC" }).click();
    await waitFor(() => expect(engine.hushed).toBe(1));
    expect(engine.faded).toBe(1);
  });

  it("registers AI cancellation with the Studio panic handler", async () => {
    controllerModel = new SlowModel();
    let registered: (() => void) | null = null;
    const studio = fakeStudio((handler) => {
      registered = handler;
      return () => {};
    });
    let controller: AiController | null = null;
    render(<AiProbe studio={studio} onController={(value) => { controller = value; }} />);
    await waitFor(() => expect(registered).not.toBeNull());
    const pending = controller!.prompt("add hats");
    await waitFor(() => expect(controller!.getState().busy).toBe(true));
    act(() => registered?.());
    await pending;
    expect(controllerModel.cancelled).toBe(true);
    expect(controller!.getState().busy).toBe(false);
    expect(controller!.getState().autoRunning).toBe(false);
  });
});
