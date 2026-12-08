import { GeminiServerModel, MockModel, type PatternModel } from "../../ai/model";
import { isNativeBridgeAvailable } from "../../bridge/native";
import { NativeModel } from "../../bridge/nativeModel";

export type AiProvider = "gemini" | "mock" | "native";

export interface AiModelSettings {
  provider: AiProvider;
  nativeModel?: string;
}

const STORAGE_KEY = "beast.ai.settings.v2";

const DEFAULTS: AiModelSettings = {
  provider: "gemini",
  nativeModel: "LiquidAI/LFM3-1.7B-MLX-4bit",
};

export function loadModelSettings(): AiModelSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AiModelSettings>;
    return {
      provider:
        parsed.provider === "mock"
          ? "mock"
          : parsed.provider === "native" && isNativeBridgeAvailable()
            ? "native"
            : "gemini",
      nativeModel:
        typeof parsed.nativeModel === "string" ? parsed.nativeModel : DEFAULTS.nativeModel,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveModelSettings(settings: AiModelSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // private mode / blocked storage
  }
}

export function createModel(settings: AiModelSettings): PatternModel {
  if (settings.provider === "native" && isNativeBridgeAvailable()) {
    return new NativeModel(undefined, settings.nativeModel);
  }
  if (settings.provider === "mock") {
    return new MockModel({ firstChunkDelayMs: 60, chunkDelayMs: 10 });
  }
  return new GeminiServerModel();
}
