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
    ? ["mock", "openai", "native"]
    : ["mock", "openai"];
  return (
    <div class="flex flex-col gap-2">
      <div class="flex items-center justify-between border-b border-outline pb-2">
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">MODEL</span>
        <span
          class={`rounded-full border px-2 py-0.5 font-label text-[12px] uppercase ${
            info.ready ? "border-primary/40 text-primary" : "border-danger/50 text-danger"
          }`}
        >
          {info.ready ? "READY" : "OFFLINE"}
        </span>
      </div>

      <div class={`grid gap-1 ${providers.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {providers.map((provider) => (
          <button
            key={provider}
            type="button"
            aria-pressed={settings.provider === provider}
            class={`h-8 rounded-sm border font-label text-[12px] uppercase ${
              settings.provider === provider
                ? "border-primary bg-primary/15 text-primary"
                : "border-outline bg-surface-raised text-on-surface-dim"
            }`}
            onClick={() => set({ provider })}
          >
            {provider === "mock" ? "MOCK" : provider === "openai" ? "OPENAI" : "NATIVE"}
          </button>
        ))}
      </div>

      <div class="truncate font-code text-[12px] text-on-surface-dim">{info.name}</div>

      {settings.provider === "native" ? (
        <div class="flex flex-col gap-1.5">
          <label class="flex flex-col gap-0.5">
            <span class="font-label text-[12px] uppercase text-on-surface-dim">MLX MODEL ID</span>
            <input
              type="text"
              value={settings.nativeModel ?? "LiquidAI/LFM3-1.7B-MLX-4bit"}
              spellcheck={false}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-code text-[12px] text-on-surface"
              onInput={(event) => set({ nativeModel: event.currentTarget.value })}
            />
          </label>
          <p class="rounded-sm border border-outline bg-surface-raised px-2 py-1.5 font-label text-[12px] uppercase leading-5 text-on-surface-dim">
            ON-DEVICE MLX — THE FIRST PROMPT DOWNLOADS THE MODEL ON WI-FI.
          </p>
        </div>
      ) : null}

      {settings.provider === "openai" ? (
        <div class="flex flex-col gap-1.5">
          <label class="flex flex-col gap-0.5">
            <span class="font-label text-[12px] uppercase text-on-surface-dim">BASE URL</span>
            <input
              type="url"
              value={settings.baseUrl}
              spellcheck={false}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-code text-[12px] text-on-surface"
              onInput={(event) => set({ baseUrl: event.currentTarget.value })}
            />
          </label>
          <label class="flex flex-col gap-0.5">
            <span class="font-label text-[12px] uppercase text-on-surface-dim">MODEL</span>
            <input
              type="text"
              value={settings.model}
              spellcheck={false}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-code text-[12px] text-on-surface"
              onInput={(event) => set({ model: event.currentTarget.value })}
            />
          </label>
          <label class="flex flex-col gap-0.5">
            <span class="font-label text-[12px] uppercase text-on-surface-dim">API KEY (LOCAL ONLY)</span>
            <input
              type="password"
              value={settings.apiKey}
              autocomplete="off"
              spellcheck={false}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-code text-[12px] text-on-surface"
              onInput={(event) => set({ apiKey: event.currentTarget.value })}
            />
          </label>
        </div>
      ) : null}

      <div class="mt-1 flex items-center justify-between rounded-sm border border-outline bg-surface-raised px-2 py-1.5">
        <span class="font-label text-[12px] uppercase text-on-surface-dim">UNDO STACK</span>
        <div class="flex items-center gap-2">
          <span class="font-code text-[12px] text-on-surface">{state.undoCount}</span>
          <button
            type="button"
            disabled={state.undoCount === 0}
            class="h-7 rounded-sm border border-outline px-2 font-label text-[12px] uppercase text-on-surface disabled:opacity-40"
            onClick={onUndo}
          >
            UNDO
          </button>
        </div>
      </div>
      {state.lastError ? (
        <p class="rounded-sm border border-danger/50 bg-danger/10 px-2 py-1.5 font-label text-[12px] uppercase text-danger">
          {state.lastError}
        </p>
      ) : null}
    </div>
  );
}
