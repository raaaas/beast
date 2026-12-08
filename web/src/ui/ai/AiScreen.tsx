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

const MODES: readonly { id: AiMode; label: string }[] = [
  { id: "transcribe", label: "AUDIO TO MIDI" },
  { id: "prompt", label: "AI CO-PRODUCER" },
  { id: "auto", label: "AUTO EVOLVE" },
];

export function AiScreen({
  studio,
  onOpenInWalzer,
}: {
  studio: Studio;
  onOpenInWalzer?: (code: string, bpm: number) => void;
}) {
  const [mode, setMode] = useState<AiMode>("transcribe");
  const [settings, setSettings] = useState<AiModelSettings>(loadModelSettings);
  const [auto, setAuto] = useState<AiSettings>({ bars: 2, energy: 0.65, moodX: 0.6, moodY: 0.5 });
  const [prompt, setPrompt] = useState("");
  const [targetId, setTargetId] = useState("");

  const model = useMemo(
    () => createModel(settings),
    [settings.provider, settings.nativeModel],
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
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-outline pb-2.5">
        <div role="tablist" aria-label="AI mode" class="inline-flex rounded-sm border border-outline bg-surface p-1">
          {MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={mode === item.id}
              class={`h-9 rounded-sm px-4 font-label text-xs uppercase tracking-wider transition-colors ${
                mode === item.id
                  ? "bg-primary font-bold text-[#0a0b10]"
                  : "text-on-surface-dim hover:text-on-surface"
              }`}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span class="font-mono text-xs text-on-surface-dim">{model.info().name}</span>
      </div>

      {/* Full-width Studio Mode for Audio-to-Stems & Musical MIDI */}
      {mode === "transcribe" ? (
        <TranscribePanel
          controller={controller}
          studio={studio}
          onOpenInWalzer={onOpenInWalzer}
        />
      ) : (
        <>
          <div class="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
            <aside class="flex min-h-0 shrink-0 flex-col gap-2 overflow-y-auto lg:w-[260px]">
              {mode === "auto" ? (
                <AutoPanel
                  settings={auto}
                  state={state}
                  onChange={(patch) => setAuto((current) => ({ ...current, ...patch }))}
                  onStart={() => void startAuto()}
                  onStop={() => controller.stopAuto()}
                />
              ) : (
                <div class="flex flex-col gap-2 rounded-sm border border-outline bg-surface p-3">
                  <span class="border-b border-outline pb-2 font-label text-xs uppercase tracking-wider text-on-surface-dim">
                    TARGET PAD
                  </span>
                  <select
                    aria-label="Target pad"
                    value={targetId}
                    class="h-9 rounded-sm border border-outline bg-surface-raised px-2 font-label text-xs uppercase text-on-surface"
                    onChange={(event) => setTargetId(event.currentTarget.value)}
                  >
                    {eligible.map((pad) => (
                      <option key={pad.id} value={pad.id}>
                        {pad.label} • {pad.group}
                      </option>
                    ))}
                  </select>
                  <p class="font-body text-xs leading-5 text-on-surface-dim">
                    Describe a Techno, Psytrance, or Acid change. Nothing applies until you press ACCEPT.
                  </p>
                  {eligible.length === 0 ? (
                    <p class="rounded-sm border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 font-label text-xs uppercase text-amber-300">
                      ENABLE A COLUMN UNDER AI MAY TOUCH
                    </p>
                  ) : null}
                </div>
              )}
            </aside>

            <section class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1" aria-label="AI proposals">
              {state.proposals.length === 0 ? (
                <div class="flex min-h-[200px] flex-1 items-center justify-center rounded-sm border border-dashed border-outline bg-surface/50 p-6 text-center">
                  <p class="font-label text-xs uppercase leading-6 tracking-wider text-on-surface-dim">
                    NO PROPOSALS YET
                    <br />
                    DESCRIBE A TECHNO OR PSYTRANCE EDIT BELOW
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

            <aside class="flex shrink-0 flex-col gap-3 overflow-y-auto rounded-sm border border-outline bg-surface p-3 lg:w-[270px]">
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
            <div class="flex h-12 shrink-0 items-center gap-2">
              <input
                type="text"
                value={prompt}
                placeholder="e.g. rolling 144 BPM psytrance K-B-B-B bass in F Phrygian with resonant 303 sweep"
                aria-label="AI prompt"
                class="h-12 min-w-0 flex-1 rounded-sm border border-outline bg-surface px-4 font-body text-sm text-on-surface placeholder:text-on-surface-dim"
                onInput={(event) => setPrompt(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void sendPrompt();
                }}
              />
              <button
                type="button"
                disabled={state.busy}
                class="ai-gradient h-12 shrink-0 rounded-sm px-6 font-label text-xs font-bold uppercase tracking-wider text-background disabled:opacity-50"
                onClick={() => void sendPrompt()}
              >
                {state.busy ? "THINKING..." : "SEND"}
              </button>
            </div>
          ) : null}
        </>
      )}
    </main>
  );
}
