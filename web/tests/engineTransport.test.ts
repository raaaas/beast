import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  repl: null as null | { scheduler: { now: () => number }; setCps: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; evaluate: ReturnType<typeof vi.fn> },
  context: null as null | { state: string; suspend: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> },
  hush: vi.fn(),
  evaluate: vi.fn(async () => undefined),
}));

vi.mock("@strudel/web", () => {
  const repl = {
    scheduler: { now: () => 0 },
    setCps: vi.fn(),
    stop: vi.fn(),
    evaluate: vi.fn(async () => undefined),
  };
  const context = {
    state: "running",
    suspend: vi.fn(async () => {
      context.state = "suspended";
    }),
    resume: vi.fn(async () => {
      context.state = "running";
    }),
  };
  mocks.repl = repl;
  mocks.context = context;
  return {
    Pattern: class Pattern {
      queryArc() {
        return [];
      }
    },
    initStrudel: vi.fn(async () => repl),
    initAudio: vi.fn(async () => undefined),
    hush: mocks.hush,
    evaluate: mocks.evaluate,
    getAudioContext: () => context,
    getSuperdoughAudioController: () => ({ output: { destinationGain: null } }),
    samples: vi.fn(async () => undefined),
    superdough: vi.fn(async () => undefined),
    evalScope: vi.fn(async () => []),
    isPattern: vi.fn(() => true),
    miniAllStrings: vi.fn(),
    transpiler: vi.fn(() => ({ output: "" })),
  };
});

import { StrudelEngine } from "../src/engine/engine";

describe("StrudelEngine transport controls", () => {
  it("stop hushes, stops the scheduler, resets the clock and emits bar 1", async () => {
    const engine = new StrudelEngine();
    await engine.init();
    const seen: { cycle: number; pos: number }[] = [];
    engine.onCycle((cycle, pos) => seen.push({ cycle, pos }));

    engine.stop();

    expect(mocks.hush).toHaveBeenCalled();
    expect(mocks.repl?.stop).toHaveBeenCalled();
    expect(seen).toEqual([{ cycle: 0, pos: 0 }]);
    expect(engine.nowCycle()).toBe(0);
  });

  it("pause suspends the AudioContext and resume restores it", async () => {
    const engine = new StrudelEngine();
    await engine.init();
    await engine.pause();
    expect(mocks.context?.state).toBe("suspended");
    expect(mocks.context?.suspend).toHaveBeenCalledTimes(1);

    await engine.resume();
    expect(mocks.context?.state).toBe("running");
    expect(mocks.context?.resume).toHaveBeenCalled();
  });

  it("resumes a suspended context when stop is called while paused", async () => {
    const engine = new StrudelEngine();
    await engine.init();
    await engine.pause();
    engine.stop();
    expect(mocks.context?.resume).toHaveBeenCalled();
  });
});
