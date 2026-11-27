import type { LatencySample, PlayEngine } from "./engine";
import type { MonoModel, Quantize } from "../state/types";
import type { ValidateResult } from "./validator";

/**
 * Keeps the last successfully evaluated program and restores it when a later
 * apply throws. Strudel can clear the active pattern before a bad evaluation
 * fails; this wrapper makes the "music kept running" guarantee observable.
 */
export class SafeEngine implements PlayEngine {
  private lastGood: string | null = null;

  constructor(private readonly inner: PlayEngine) {}

  lastGoodProgram(): string | null {
    return this.lastGood;
  }

  init(): Promise<void> {
    return this.inner.init();
  }

  setBpm(bpm: number): void {
    this.inner.setBpm(bpm);
  }

  async apply(program: string, at: Quantize): Promise<void> {
    try {
      await this.inner.apply(program, at);
      this.lastGood = program;
    } catch (error) {
      if (this.lastGood && this.lastGood !== program) {
        try {
          await this.inner.apply(this.lastGood, "now");
        } catch {
          // The original error is the useful one; status/panic handle the rest.
        }
      }
      throw error;
    }
  }

  hush(): void {
    this.inner.hush();
  }

  stop(): void {
    // A stopped transport must not resurrect the previous program on a later
    // failed apply. The next successful apply becomes the new last good.
    this.lastGood = null;
    this.inner.stop();
  }

  pause(): Promise<void> {
    return this.inner.pause();
  }

  resume(): Promise<void> {
    return this.inner.resume();
  }

  validate(code: string): Promise<ValidateResult> {
    return this.inner.validate(code);
  }

  onCycle(cb: (cycle: number, pos: number) => void): () => void {
    return this.inner.onCycle(cb);
  }

  loadSamples(map: Record<string, string[]> | string): Promise<void> {
    return this.inner.loadSamples(map);
  }

  isReady(): boolean {
    return this.inner.isReady();
  }

  nowCycle(): number {
    return this.inner.nowCycle();
  }

  markTap(): void {
    this.inner.markTap();
  }

  lastLatency(): LatencySample | null {
    return this.inner.lastLatency();
  }

  onLatency(cb: (sample: LatencySample) => void): () => void {
    return this.inner.onLatency(cb);
  }

  fadeOut(seconds: number): Promise<void> {
    return this.inner.fadeOut(seconds);
  }

  restoreMaster(): void {
    this.inner.restoreMaster();
  }

  async audition(model: MonoModel, degree: number, midi?: number): Promise<void> {
    await this.inner.audition(model, degree, midi);
  }

  async ensureRunning(): Promise<void> {
    if (this.inner.ensureRunning) await this.inner.ensureRunning();
    else await this.inner.init();
  }

  dispose(): void {
    this.inner.dispose();
  }
}
