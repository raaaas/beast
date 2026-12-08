import type { AiState } from "../../ai/controller";
import { isNativeBridgeAvailable } from "../../bridge/native";
import type { AiModelSettings } from "./modelSettings";

export function ModelPanel({
  settings,
  info,
  state,
  onChange,
  onUndo,
}: {
  settings: AiModelSettings;
  info: { name: string; ready: boolean };
  state: AiState;
  onChange: (settings: AiModelSettings) => void;
  onUndo: () => void;
}) {
  const set = (patch: Partial<AiModelSettings>) => onChange({ ...settings, ...patch });
  const providers: AiModelSettings["provider"][] = isNativeBridgeAvailable()
    ? ["gemini", "mock", "native"]
    : ["gemini", "mock"];

  return (
    <div class="flex flex-col gap-2.5">
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          AI ENGINE
        </span>
        <span class="font-mono text-[11px] uppercase text-primary">
          {settings.provider === "gemini" ? "SERVER PROXY" : settings.provider.toUpperCase()}
        </span>
      </div>

      <div class={`grid gap-1 ${providers.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {providers.map((provider) => (
          <button
            key={provider}
            type="button"
            aria-pressed={settings.provider === provider}
            class={`h-8 rounded-sm border font-label text-[11px] font-semibold uppercase tracking-wider ${
              settings.provider === provider
                ? "border-primary bg-primary/15 text-primary"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
            onClick={() => set({ provider })}
          >
            {provider === "gemini" ? "GEMINI" : provider === "mock" ? "OFFLINE" : "NATIVE"}
          </button>
        ))}
      </div>

      <div class="truncate font-mono text-[11px] text-on-surface-dim">{info.name}</div>

      {settings.provider === "gemini" ? (
        <p class="rounded-sm border border-outline/70 bg-background/70 px-2.5 py-2 text-[11px] leading-4 text-on-surface-dim">
          Powered by server-side Gemini audio &amp; pattern analysis. API credentials stay on the server.
        </p>
      ) : null}

      {settings.provider === "native" ? (
        <label class="flex flex-col gap-1">
          <span class="font-label text-[11px] uppercase text-on-surface-dim">MLX MODEL ID</span>
          <input
            type="text"
            value={settings.nativeModel ?? "LiquidAI/LFM3-1.7B-MLX-4bit"}
            spellcheck={false}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-mono text-xs text-on-surface"
            onInput={(event) => set({ nativeModel: event.currentTarget.value })}
          />
        </label>
      ) : null}

      <div class="flex items-center justify-between rounded-sm border border-outline bg-surface-raised px-2.5 py-1.5">
        <span class="font-label text-[11px] uppercase text-on-surface-dim">UNDO STACK</span>
        <div class="flex items-center gap-2">
          <span class="font-mono text-xs text-on-surface">{state.undoCount}</span>
          <button
            type="button"
            disabled={state.undoCount === 0}
            class="h-7 rounded-sm border border-outline px-2 font-label text-[11px] uppercase text-on-surface hover:border-primary disabled:opacity-40"
            onClick={onUndo}
          >
            UNDO
          </button>
        </div>
      </div>

      {state.lastError ? (
        <p class="rounded-sm border border-rose-500/50 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-300">
          {state.lastError}
        </p>
      ) : null}
    </div>
  );
}
