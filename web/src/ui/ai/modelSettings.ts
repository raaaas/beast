import { MockModel, OpenAICompatModel, type PatternModel } from "../../ai/model";
import { isNativeBridgeAvailable } from "../../bridge/native";
import { NativeModel } from "../../bridge/nativeModel";

export type AiProvider = "mock" | "openai" | "native";

export interface AiModelSettings {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  nativeModel?: string;
}

const STORAGE_KEY = "beast.ai.settings.v1";

const DEFAULTS: AiModelSettings = {
  provider: "mock",
  baseUrl: "http://localhost:8000/v1",
  model: "qwen2.5-coder-7b",
  apiKey: "",
  nativeModel: "LiquidAI/LFM3-1.7B-MLX-4bit",
};

export function loadModelSettings(): AiModelSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AiModelSettings>;
    return {
      provider:
        parsed.provider === "openai"
          ? "openai"
          : parsed.provider === "native" && isNativeBridgeAvailable()
            ? "native"
            : "mock",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : DEFAULTS.baseUrl,
      model: typeof parsed.model === "string" ? parsed.model : DEFAULTS.model,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      nativeModel:
        typeof parsed.nativeModel === "string" ? parsed.nativeModel : DEFAULTS.nativeModel,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** The API key lives in localStorage only and is never bundled or logged. */
export function saveModelSettings(settings: AiModelSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // private mode / blocked storage: keep the in-memory settings only
  }
}

export function createModel(settings: AiModelSettings): PatternModel {
  if (settings.provider === "native" && isNativeBridgeAvailable()) {
    return new NativeModel(undefined, settings.nativeModel);
  }
  if (settings.provider === "openai") {
    return new OpenAICompatModel({
      baseUrl: settings.baseUrl,
      model: settings.model,
      apiKey: settings.apiKey,
    });
  }
  return new MockModel({ firstChunkDelayMs: 80, chunkDelayMs: 12 });
}
