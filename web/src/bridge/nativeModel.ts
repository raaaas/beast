import type { PatternModel } from "../ai/model";
import { getNativeBridge, isNativeBridgeAvailable, type NativeBridge } from "./native";

const DEFAULT_MODEL = "LiquidAI/LFM3-1.7B-MLX-4bit";

/** PatternModel backed by the on-device MLX runner through the SPEC §7 bridge. */
export class NativeModel implements PatternModel {
  private activeId: number | null = null;
  private cancelled = false;
  private loading: Promise<unknown> | null = null;

  constructor(
    private readonly bridge: NativeBridge = getNativeBridge(),
    private readonly modelId = DEFAULT_MODEL,
  ) {
    bridge.on("llm.unloaded", () => {
      this.loading = null;
    });
  }

  private ensureLoaded(): Promise<unknown> {
    this.loading ??= this.bridge.loadModel(this.modelId).catch((error: unknown) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  async *generate(req: {
    system: string;
    user: string;
    maxTokens: number;
    temperature: number;
    stop?: string[];
  }): AsyncIterable<string> {
    this.cancelled = false;
    await this.ensureLoaded();
    const stream = this.bridge.generate(req, (id) => { this.activeId = id; });
    try {
      for await (const token of stream) {
        if (this.cancelled) return;
        yield token;
      }
    } finally {
      this.activeId = null;
    }
  }

  cancel(): void {
    this.cancelled = true;
    if (this.activeId !== null) {
      this.bridge.cancel(this.activeId);
      this.activeId = null;
    }
  }

  info(): { name: string; ready: boolean } {
    return { name: "Native (on-device)", ready: isNativeBridgeAvailable() };
  }
}
