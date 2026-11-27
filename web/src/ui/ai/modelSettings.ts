import { MockModel, OpenAICompatModel, type PatternModel } from "../../ai/model";

export type AiProvider = "mock" | "openai";

export interface AiModelSettings {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
}

const STORAGE_KEY = "beast.ai.settings.v1";

const DEFAULTS: AiModelSettings = {
  provider: "mock",
  baseUrl: "http://localhost:8000/v1",
  model: "qwen2.5-coder-7b",
  apiKey: "",
};

export function loadModelSettings(): AiModelSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AiModelSettings>;
    return {
      provider: parsed.provider === "openai" ? "openai" : "mock",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : DEFAULTS.baseUrl,
      model: typeof parsed.model === "string" ? parsed.model : DEFAULTS.model,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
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
  if (settings.provider === "openai") {
    return new OpenAICompatModel({
      baseUrl: settings.baseUrl,
      model: settings.model,
      apiKey: settings.apiKey,
    });
  }
  return new MockModel({ firstChunkDelayMs: 80, chunkDelayMs: 12 });
}
