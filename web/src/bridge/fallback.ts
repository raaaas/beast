import { MockModel, type PatternModel } from "../ai/model";
import { isNativeBridgeAvailable } from "./native";
import { NativeModel } from "./nativeModel";

/** Browser default: always available, no network, no native dependency. */
export function createFallbackModel(firstChunkDelayMs = 80): PatternModel {
  return new MockModel({ firstChunkDelayMs, chunkDelayMs: 12 });
}

/** Native when the WKWebView bridge exists, otherwise the mock model. */
export function createPreferredModel(): PatternModel {
  return isNativeBridgeAvailable() ? new NativeModel() : createFallbackModel();
}
