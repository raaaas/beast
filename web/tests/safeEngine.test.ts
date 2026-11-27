import { describe, expect, it, vi } from "vitest";
import type { LatencySample, PlayEngine } from "../src/engine/engine";
import { SafeEngine } from "../src/engine/safeEngine";
import type { Quantize } from "../src/state/types";

class FlakyEngine implements PlayEngine {
  calls: { program: string; at: Quantize }[] = [];
  failNext = false;
  resumed = 0;
  stopped = 0;
  paused = 0;
  resumedFromPause = 0;
  constructor(private readonly failOn?: string) {}

  async init(): Promise<void> {}
  setBpm(): void {}
  async apply(program: string, at: Quantize): Promise<void> {
    if (program === this.failOn || this.failNext) {
      this.failNext = false;
      throw new Error(`bad pattern ${program}`);
    }
    this.calls.push({ program, at });
  }
  hush(): void {}
  stop(): void {
    this.stopped++;
  }
  async pause(): Promise<void> {
    this.paused++;
  }
  async resume(): Promise<void> {
    this.resumedFromPause++;
  }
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
    return 0;
  }
  markTap(): void {}
  lastLatency(): LatencySample | null {
    return null;
  }
  onLatency(): () => void {
    return () => {};
  }
  async fadeOut(): Promise<void> {}
  restoreMaster(): void {}
  async audition(): Promise<void> {}
  async ensureRunning(): Promise<void> {
    this.resumed++;
  }
  dispose(): void {}
}

describe("SafeEngine", () => {
  it("restores the last good program when a later apply throws", async () => {
    const inner = new FlakyEngine("bad");
    const engine = new SafeEngine(inner);
    await engine.apply("good", "cycle");
    expect(engine.lastGoodProgram()).toBe("good");

    await expect(engine.apply("bad", "cycle")).rejects.toThrow("bad pattern bad");
    expect(inner.calls.map((call) => call.program)).toEqual(["good", "good"]);
    expect(inner.calls.at(-1)?.at).toBe("now");
    expect(engine.lastGoodProgram()).toBe("good");
  });

  it("does not invent a restore program before the first success", async () => {
    const inner = new FlakyEngine("bad");
    const engine = new SafeEngine(inner);
    await expect(engine.apply("bad", "cycle")).rejects.toThrow();
    expect(inner.calls).toHaveLength(0);
    expect(engine.lastGoodProgram()).toBeNull();
  });

  it("clears the last good program on stop and starts cleanly afterwards", async () => {
    const inner = new FlakyEngine();
    const engine = new SafeEngine(inner);
    await engine.apply("good", "cycle");
    engine.stop();
    expect(inner.stopped).toBe(1);
    expect(engine.lastGoodProgram()).toBeNull();

    await engine.apply("after-stop", "now");
    expect(engine.lastGoodProgram()).toBe("after-stop");
    expect(inner.calls.at(-1)?.program).toBe("after-stop");
  });

  it("delegates pause and resume", async () => {
    const inner = new FlakyEngine();
    const engine = new SafeEngine(inner);
    await engine.pause();
    await engine.resume();
    expect(inner.paused).toBe(1);
    expect(inner.resumedFromPause).toBe(1);
  });

  it("delegates AudioContext resume checks", async () => {
    const inner = new FlakyEngine();
    const engine = new SafeEngine(inner);
    await engine.ensureRunning();
    expect(inner.resumed).toBe(1);
    expect(vi.isMockFunction(inner.init)).toBe(false);
  });
});
