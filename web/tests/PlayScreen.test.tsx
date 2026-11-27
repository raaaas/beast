import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import type { LatencySample, PlayEngine } from "../src/engine/engine";
import { PlayScreen } from "../src/ui/play/PlayScreen";

afterEach(cleanup);

class FakeEngine implements PlayEngine {
  applied: string[] = [];
  faded = false;
  hushed = false;
  resumed = 0;
  private cycle = 3.2;
  private latency: LatencySample | null = null;
  private cycleListeners = new Set<(cycle: number, pos: number) => void>();
  private latencyListeners = new Set<(sample: LatencySample) => void>();

  async init(): Promise<void> {}
  setBpm(): void {}
  async apply(program: string): Promise<void> {
    this.applied.push(program);
  }
  hush(): void {
    this.hushed = true;
  }
  async validate() {
    return { ok: true };
  }
  onCycle(cb: (cycle: number, pos: number) => void): () => void {
    this.cycleListeners.add(cb);
    return () => this.cycleListeners.delete(cb);
  }
  async loadSamples(): Promise<void> {}
  isReady(): boolean {
    return true;
  }
  nowCycle(): number {
    return this.cycle;
  }
  markTap(): void {}
  lastLatency(): LatencySample | null {
    return this.latency;
  }
  onLatency(cb: (sample: LatencySample) => void): () => void {
    this.latencyListeners.add(cb);
    return () => this.latencyListeners.delete(cb);
  }
  async fadeOut(): Promise<void> {
    this.faded = true;
  }
  restoreMaster(): void {}
  async audition(): Promise<void> {}
  async ensureRunning(): Promise<void> {
    this.resumed++;
  }
  dispose(): void {}

  emit(cycle: number, pos: number): void {
    this.cycle = cycle;
    for (const listener of this.cycleListeners) listener(cycle, pos);
  }

  emitLatency(sample: LatencySample): void {
    this.latency = sample;
    for (const listener of this.latencyListeners) listener(sample);
  }
}

const LATENCY: LatencySample = {
  mode: "cycle",
  tapCycle: 3.2,
  targetCycle: 4,
  scheduledMs: 1454,
  detectedMs: 1470,
  audibleMs: 1480,
  outputLatencyMs: 10,
  at: 0,
};

describe("PlayScreen (quantized pad UI)", () => {
  it("shows queued until the next cycle, then playing", () => {
    const engine = new FakeEngine();
    render(<PlayScreen engine={engine} />);

    fireEvent.click(screen.getByRole("button", { name: /OFFBEAT, drums, idle/ }));
    expect(engine.resumed).toBeGreaterThan(0);
    expect(screen.getByText("Queued")).toBeTruthy();
    expect(engine.applied[0]).toContain('$: (s("white*8")');
    expect(engine.applied[0]).toContain(".gain(0.75)");

    act(() => engine.emit(3.5, 0.5));
    expect(screen.getByText("Queued")).toBeTruthy();

    act(() => engine.emit(4, 0));
    expect(screen.queryByText("Queued")).toBeNull();
    expect(screen.getByRole("button", { name: /OFFBEAT, drums, playing/ })).toBeTruthy();
  });

  it("shows measured latency in the transport status chip", () => {
    const engine = new FakeEngine();
    render(<PlayScreen engine={engine} />);
    act(() => engine.emitLatency(LATENCY));
    expect(screen.getByText("LAT 1480 MS")).toBeTruthy();
  });

  it("panic fades, hushes, and starts the safe loop", async () => {
    const engine = new FakeEngine();
    render(<PlayScreen engine={engine} />);

    fireEvent.click(screen.getByRole("button", { name: /Panic/ }));

    await waitFor(() => expect(engine.hushed).toBe(true));
    expect(engine.faded).toBe(true);
    const lastProgram = engine.applied.at(-1) ?? "";
    expect(lastProgram).toContain('$: (s("sbd*4")');
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /KICK 4X4, drums, playing/ })).toBeTruthy(),
    );
  });
});
