import { useEffect, useMemo, useState } from "preact/hooks";
import type { AiMode, AiSettings } from "../../ai/controller";
import type { Studio } from "../studio/useStudio";
import { AiMayTouch } from "./AiMayTouch";
import { AutoPanel } from "./AutoPanel";
import { ModelPanel } from "./ModelPanel";
import { ProposalCard } from "./ProposalCard";
import { TranscribePanel } from "./TranscribePanel";
import { createModel, loadModelSettings, saveModelSettings, type AiModelSettings } from "./modelSettings";
import { useAiController } from "./useAiController";

const MODES: readonly AiMode[] = ["prompt", "auto", "transcribe"];

export function AiScreen({ studio }: { studio: Studio }) {
  const [mode, setMode] = useState<AiMode>("prompt");
  const [settings, setSettings] = useState<AiModelSettings>(loadModelSettings);
  const [auto, setAuto] = useState<AiSettings>({ bars: 2, energy: 0.55, moodX: 0.6, moodY: 0.5 });
  const [prompt, setPrompt] = useState("");
  const [targetId, setTargetId] = useState("");

  const model = useMemo(
    () => createModel(settings),
    [settings.provider, settings.baseUrl, settings.model, settings.apiKey, settings.nativeModel],
  );
  const { controller, state } = useAiController(studio, model);

  useEffect(() => saveModelSettings(settings), [settings]);
  useEffect(() => {
    controller.setSettings(auto);
  }, [auto.bars, auto.energy, auto.moodX, auto.moodY, controller]);

  const allowed = new Set(
    studio.project.channels.filter((channel) => channel.aiAllowed).map((channel) => channel.col),
  );
  const eligible = studio.project.pads.filter((pad) => !pad.locked && allowed.has(pad.col));

  useEffect(() => {
    if (eligible.some((pad) => pad.id === targetId)) return;
    const active = eligible.find((pad) => studio.selection.target.includes(pad.id));
    setTargetId(active?.id ?? eligible[0]?.id ?? "");
  }, [eligible, studio.selection.target, targetId]);

  async function startAuto() {
    await studio.ensureAudio();
    controller.startAuto();
  }

  async function sendPrompt() {
    const proposal = await controller.prompt(prompt, targetId || undefined);
    if (proposal) setPrompt("");
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
      <div class="flex shrink-0 items-center justify-between gap-2">
        <div role="tablist" aria-label="AI mode" class="inline-flex rounded-sm border border-outline bg-surface p-1">
          {MODES.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={mode === item}
              class={`h-9 rounded-sm px-4 font-label text-[12px] uppercase tracking-wider ${
                mode === item ? "bg-primary font-bold text-background" : "text-on-surface-dim hover:text-on-surface"
              }`}
              onClick={() => setMode(item)}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
        <div class="flex items-center gap-2">
          <span class="rounded-full border border-outline bg-surface px-3 py-1 font-label text-[12px] uppercase text-primary">
            {model.info().name}
          </span>
          <span
            class={`rounded-full border px-3 py-1 font-label text-[12px] uppercase ${
              studio.engine?.isReady() ? "border-primary/40 text-primary" : "border-on-surface-dim/40 text-on-surface-dim"
            }`}
          >
            {studio.engine?.isReady() ? "ENGINE OK" : "ENGINE IDLE"}
          </span>
          <span class="rounded-full border border-outline bg-surface px-3 py-1 font-code text-[12px] text-on-surface-dim">
            TEMP 0.7
          </span>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 gap-3">
        <aside class="flex min-h-0 w-[260px] shrink-0 flex-col gap-2 overflow-y-auto">
          {mode === "auto" ? (
            <AutoPanel
              settings={auto}
              state={state}
              onChange={(patch) => setAuto((current) => ({ ...current, ...patch }))}
              onStart={() => void startAuto()}
              onStop={() => controller.stopAuto()}
            />
          ) : null}
          {mode === "transcribe" ? (
            <TranscribePanel controller={controller} studio={studio} />
          ) : null}
          {mode === "prompt" ? (
            <div class="flex flex-col gap-2 rounded-md border border-outline bg-surface p-3">
              <span class="border-b border-outline pb-2 font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
                TARGET PAD
              </span>
              <select
                aria-label="Target pad"
                value={targetId}
                class="h-9 rounded-sm border border-outline bg-surface-raised px-2 font-label text-[12px] uppercase text-on-surface"
                onChange={(event) => setTargetId(event.currentTarget.value)}
              >
                {eligible.map((pad) => (
                  <option key={pad.id} value={pad.id}>
                    {pad.label} • {pad.group}
                  </option>
                ))}
              </select>
              <p class="font-body text-[12px] leading-5 text-on-surface-dim">
                One instruction becomes one proposal. Nothing changes until you press ACCEPT.
              </p>
              {eligible.length === 0 ? (
                <p class="rounded-sm border border-warning/40 bg-warning/10 px-2 py-1.5 font-label text-[12px] uppercase text-warning">
                  ENABLE A COLUMN UNDER AI MAY TOUCH
                </p>
              ) : null}
            </div>
          ) : null}
        </aside>

        <section class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1" aria-label="AI proposals">
          {state.proposals.length === 0 ? (
            <div class="flex min-h-[200px] flex-1 items-center justify-center rounded-md border border-dashed border-outline bg-surface/50 p-6 text-center">
              <p class="font-label text-[12px] uppercase leading-5 tracking-wider text-on-surface-dim">
                NO PROPOSALS YET
                <br />
                PROMPT AN EDIT OR START AUTO
              </p>
            </div>
          ) : (
            state.proposals.map((proposal) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                onAccept={(id) => void controller.accept(id)}
                onReject={(id) => void controller.reject(id)}
                onLock={(padId) => controller.lockPad(padId)}
              />
            ))
          )}
        </section>

        <aside class="flex w-[280px] shrink-0 flex-col gap-3 overflow-y-auto rounded-md border border-outline bg-surface p-3">
          <ModelPanel
            settings={settings}
            info={model.info()}
            state={state}
            onChange={setSettings}
            onUndo={() => void controller.undo()}
          />
          <AiMayTouch studio={studio} />
        </aside>
      </div>

      {mode === "prompt" ? (
        <div class="flex h-14 shrink-0 items-center gap-3">
          <input
            type="text"
            value={prompt}
            placeholder="e.g. make it darker, add offbeat hats, keep the kick"
            aria-label="AI prompt"
            class="h-14 min-w-0 flex-1 rounded-sm border border-outline bg-surface px-4 font-body text-body text-on-surface placeholder:text-on-surface-dim"
            onInput={(event) => setPrompt(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void sendPrompt();
            }}
          />
          <button
            type="button"
            disabled={state.busy}
            class="ai-gradient h-14 shrink-0 rounded-sm px-8 font-label text-label font-bold uppercase tracking-wider text-background disabled:opacity-50"
            onClick={() => void sendPrompt()}
          >
            {state.busy ? "THINKING…" : "SEND"}
          </button>
        </div>
      ) : null}
    </main>
  );
}
