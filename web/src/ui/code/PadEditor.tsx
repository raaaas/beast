import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Ev } from "../../engine/validator";
import type { Pad } from "../../state/types";
import type { Studio } from "../studio/useStudio";
import { PreviewStrip } from "./PreviewStrip";
import { chipFor, debounce, type ChipState } from "./validation";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function PadEditor({
  pad,
  studio,
  seed,
}: {
  pad: Pad;
  studio: Studio;
  seed?: { padId: string; text: string } | null;
}) {
  const engine = studio.engine;
  const [draft, setDraft] = useState(pad.code);
  const [chip, setChip] = useState<ChipState>({ tone: "idle", text: "WAITING FOR INPUT" });
  const [preview, setPreview] = useState<readonly Ev[]>([]);
  const [running, setRunning] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (seed?.padId === pad.id) setDraft(seed.text);
  }, [pad.id, seed]);

  const runValidation = useMemo(
    () =>
      debounce((code: string) => {
        if (!engine) {
          setChip({ tone: "idle", text: "ENGINE OFFLINE" });
          return;
        }
        const id = ++requestId.current;
        void engine
          .validate(code)
          .then((result) => {
            if (id !== requestId.current) return;
            setChip(chipFor(result));
            setPreview(result.ok ? (result.preview ?? []) : []);
          })
          .catch((error: unknown) => {
            if (id !== requestId.current) return;
            setChip({ tone: "error", text: `ERROR: ${errorText(error)}` });
            setPreview([]);
          });
      }, 300),
    [engine],
  );

  useEffect(() => {
    if (pad.locked) {
      setChip({ tone: "idle", text: "LOCKED — EDITING BLOCKED" });
      setPreview([]);
      return;
    }
    if (!engine) {
      setChip({ tone: "idle", text: "ENGINE OFFLINE" });
      return;
    }
    setChip(chipFor(null, true));
    runValidation.call(draft);
    return () => runValidation.cancel();
  }, [draft, engine, pad.locked, runValidation]);

  async function handleRun() {
    if (pad.locked || running) return;
    if (!engine) {
      studio.flash("ENGINE OFFLINE — CANNOT VALIDATE");
      return;
    }
    setRunning(true);
    runValidation.cancel();
    try {
      const id = ++requestId.current;
      const result = await engine.validate(draft);
      if (id !== requestId.current) return;
      setChip(chipFor(result));
      setPreview(result.ok ? (result.preview ?? []) : []);
      if (!result.ok) {
        studio.flash("RUN BLOCKED — FIX THE ERROR");
        return;
      }
      studio.runPad(pad, draft, pad.quantize);
    } catch (error: unknown) {
      setChip({ tone: "error", text: `ERROR: ${errorText(error)}` });
      studio.flash("VALIDATION FAILED — MUSIC KEPT RUNNING");
    } finally {
      setRunning(false);
    }
  }

  const dirty = draft !== pad.code;
  const lines = draft.split("\n");

  return (
    <section class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 rounded-md border border-outline bg-surface p-4">
      <div class="flex items-center justify-between gap-3">
        <div class="inline-flex items-center gap-2 rounded-sm border border-outline bg-surface-raised px-3 py-1.5">
          <span
            class="h-2 w-2 rounded-full"
            style={`background:var(--color-group-${pad.group})`}
          />
          <span class="font-label text-[12px] uppercase tracking-wider text-on-surface">
            {pad.label}
          </span>
          <span class="font-label text-[12px] uppercase text-on-surface-dim">{pad.group}</span>
        </div>
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          APPLIES AT {pad.quantize.toUpperCase()}
        </span>
      </div>

      <div class="flex min-h-0 flex-1 gap-2 overflow-hidden rounded-md border border-outline bg-surface-raised p-3">
        <div
          ref={gutterRef}
          aria-hidden="true"
          class="w-8 shrink-0 overflow-hidden text-right font-code text-code leading-7 text-on-surface-dim tabular-nums"
        >
          {lines.map((_, index) => (
            <div key={index}>{String(index + 1).padStart(2, "0")}</div>
          ))}
        </div>
        <textarea
          value={draft}
          disabled={pad.locked}
          spellcheck={false}
          autocapitalize="off"
          autocomplete="off"
          aria-label={`Code for ${pad.label}`}
          class="min-h-0 min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent font-code text-code leading-7 text-on-surface outline-none disabled:opacity-50"
          onInput={(event) => setDraft(event.currentTarget.value)}
          onScroll={(event) => {
            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop;
          }}
        />
      </div>

      <div class="flex items-center justify-between gap-3">
        <div
          class={`inline-flex min-w-0 max-w-[75%] items-center gap-2 rounded-full border px-3.5 py-1.5 font-label text-[12px] uppercase tracking-wider ${
            chip.tone === "ok"
              ? "border-primary/40 text-primary"
              : chip.tone === "error"
                ? "border-danger/50 text-danger"
                : chip.tone === "checking"
                  ? "border-warning/40 text-warning"
                  : "border-outline text-on-surface-dim"
          }`}
          data-tone={chip.tone}
          title={chip.text}
        >
          <span
            class={`h-2 w-2 shrink-0 rounded-full ${
              chip.tone === "ok"
                ? "bg-primary"
                : chip.tone === "error"
                  ? "bg-danger"
                  : chip.tone === "checking"
                    ? "bg-warning"
                    : "bg-on-surface-dim"
            }`}
          />
          <span class="truncate">{chip.text}</span>
        </div>
        <span class="shrink-0 font-code text-[12px] text-on-surface-dim">
          {dirty ? "EDITED — RUN TO APPLY" : "COMMITTED"}
        </span>
      </div>

      <PreviewStrip events={preview} group={pad.group} />

      <div class="flex items-center gap-3">
        <button
          type="button"
          disabled={pad.locked || running}
          class="min-h-[56px] flex-1 rounded-sm bg-primary font-label text-label font-semibold uppercase tracking-wider text-background transition-transform active:scale-[0.97] disabled:opacity-40"
          onClick={() => void handleRun()}
        >
          {running ? "RUNNING…" : "RUN"}
        </button>
        <button
          type="button"
          disabled={pad.locked}
          class="min-h-[56px] rounded-sm border border-outline bg-surface-raised px-6 font-label text-label uppercase tracking-wider text-on-surface hover:border-on-surface-dim disabled:opacity-40"
          onClick={() => setDraft(pad.code)}
        >
          REVERT
        </button>
      </div>
    </section>
  );
}
