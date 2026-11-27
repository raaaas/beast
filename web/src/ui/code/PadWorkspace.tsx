import { useState } from "preact/hooks";
import { hashOfCode, toCode } from "../../engine/visual/toCode";
import { isVisualInSync, keepCodePatch, regenerateVisual } from "../../engine/visual/pad";
import { defaultPresetForGroup } from "../../engine/visual/presets";
import type { Pad } from "../../state/types";
import type { Studio } from "../studio/useStudio";
import { PadEditor } from "./PadEditor";
import { PadProperties } from "./PadProperties";
import { useVisualPad } from "./visual/useVisualPad";
import { VisualEditor } from "./visual/VisualEditor";

type Mode = "visual" | "code";

function VisualPane({
  pad,
  studio,
  onSwitchToCode,
}: {
  pad: Pad;
  studio: Studio;
  onSwitchToCode: () => void;
}) {
  const api = useVisualPad(pad.id, pad.group, pad.visual, studio);
  return <VisualEditor pad={pad} api={api} studio={studio} onSwitchToCode={onSwitchToCode} />;
}

export function PadWorkspace({
  pad,
  studio,
  seed,
}: {
  pad: Pad;
  studio: Studio;
  seed?: { padId: string; text: string } | null;
}) {
  const [mode, setMode] = useState<Mode>(pad.source === "visual" ? "visual" : "code");
  const mismatch = Boolean(pad.visual) && !isVisualInSync(pad);

  function openVisual() {
    if (pad.locked) {
      studio.flash("PAD LOCKED — UNLOCK IT IN CODE");
      return;
    }
    if (!pad.visual) {
      const model = defaultPresetForGroup(pad.group);
      const code = toCode(model);
      void studio.applyVisual(pad, model, code, hashOfCode(code), pad.quantize, performance.now());
    }
    setMode("visual");
  }

  function keepCode() {
    studio.updatePad(pad.id, keepCodePatch());
    setMode("code");
  }

  function backToVisual() {
    if (!pad.visual) return;
    const regenerated = regenerateVisual(pad);
    if (!regenerated) return;
    void studio.applyVisual(
      pad,
      pad.visual,
      regenerated.code,
      regenerated.hash,
      pad.quantize,
      performance.now(),
    );
    setMode("visual");
  }

  return (
    <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div class="flex shrink-0 items-center gap-2">
        <div class="inline-flex rounded-sm border border-outline bg-surface-raised p-0.5">
          <button
            type="button"
            aria-pressed={mode === "visual"}
            class={`h-7 rounded-sm px-3 font-label text-[12px] uppercase ${mode === "visual" ? "bg-primary text-background" : "text-on-surface-dim"}`}
            onClick={openVisual}
          >
            VISUAL
          </button>
          <button
            type="button"
            aria-pressed={mode === "code"}
            class={`h-7 rounded-sm px-3 font-label text-[12px] uppercase ${mode === "code" ? "bg-primary text-background" : "text-on-surface-dim"}`}
            onClick={() => setMode("code")}
          >
            CODE
          </button>
        </div>
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          {mode === "visual" ? "MODEL IS THE SOURCE OF TRUTH" : "TEXT IS THE SOURCE OF TRUTH"}
        </span>
      </div>

      {mode === "visual" && mismatch ? (
        <section class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 rounded-md border border-warning/50 bg-surface p-6">
          <h2 class="font-label text-label font-semibold uppercase tracking-wider text-warning">
            EDITED BY HAND
          </h2>
          <p class="max-w-lg text-center font-body text-[14px] text-on-surface-dim">
            This pad was changed as code after its visual model was generated. Choose which version
            wins. KEEP CODE turns the visual editor off; BACK TO VISUAL regenerates the code from the
            stored model.
          </p>
          <pre class="max-h-32 w-full overflow-auto rounded-sm border border-outline bg-surface-raised p-3 font-code text-[12px] text-on-surface-dim">
            {pad.code}
          </pre>
          <div class="flex gap-3">
            <button
              type="button"
              class="min-h-[48px] rounded-sm bg-primary px-5 font-label text-[12px] font-semibold uppercase text-background"
              onClick={keepCode}
            >
              KEEP CODE
            </button>
            <button
              type="button"
              class="min-h-[48px] rounded-sm border border-outline bg-surface-raised px-5 font-label text-[12px] uppercase text-on-surface"
              onClick={backToVisual}
            >
              BACK TO VISUAL
            </button>
          </div>
        </section>
      ) : mode === "visual" ? (
        <VisualPane pad={pad} studio={studio} onSwitchToCode={() => setMode("code")} />
      ) : (
        <div class="flex min-h-0 flex-1 gap-3">
          <PadEditor key={pad.id} pad={pad} studio={studio} seed={seed} />
          <PadProperties pad={pad} onPatch={(patch) => studio.updatePad(pad.id, patch)} />
        </div>
      )}
    </div>
  );
}
