import { useEffect, useRef, useState } from "preact/hooks";
import { serializeProject } from "../../state/serialize";
import { SNIPPET_CREDIT } from "../../lib/snippets";
import type { Studio } from "../studio/useStudio";

function stamp(value: number): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function exportProject(studio: Studio) {
  const blob = new Blob([serializeProject(studio.project)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `beast-set-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 0);
  studio.flash("PROJECT EXPORTED");
}

export function SetScreen({ studio }: { studio: Studio }) {
  const [name, setName] = useState("BEAST SET");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void studio.refreshSaved();
  }, [studio.refreshSaved]);

  async function handleSave() {
    setBusy(true);
    await studio.saveProject(name);
    setBusy(false);
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    try {
      studio.importProject(await file.text());
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const backend = studio.store.kind === "indexeddb" ? "INDEXEDDB" : "MEMORY";

  return (
    <main class="flex min-h-0 flex-1 gap-4 p-4">
      <section class="flex min-h-0 flex-1 flex-col rounded-md border border-outline bg-surface p-4">
        <div class="flex items-center justify-between border-b border-outline pb-2">
          <span class="font-label text-label uppercase tracking-wider text-on-surface">SAVED SETS</span>
          <span class="font-code text-[12px] text-on-surface-dim">
            {studio.savedSets.length} SAVED • {backend}
          </span>
        </div>

        <div class="mt-2 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
          {studio.savedSets.length === 0 ? (
            <p class="rounded-sm border border-dashed border-outline px-3 py-6 text-center font-label text-[12px] uppercase text-on-surface-dim">
              NO SAVED SETS YET
            </p>
          ) : (
            studio.savedSets.map((item) => (
              <div
                key={item.id}
                class="flex items-center justify-between gap-2 rounded-sm border border-outline bg-surface-raised px-3 py-2.5"
              >
                <div class="min-w-0">
                  <p class="truncate font-label text-[13px] uppercase tracking-wide text-on-surface">
                    {item.name}
                  </p>
                  <p class="font-code text-[12px] text-on-surface-dim">
                    {stamp(item.savedAt)} • {item.project.master.bpm} BPM • {item.project.pads.length} PADS
                  </p>
                </div>
                <button
                  type="button"
                  class="min-h-[40px] shrink-0 rounded-sm border border-outline bg-surface px-3 font-label text-[12px] uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary"
                  onClick={() => void studio.loadProject(item.id)}
                >
                  LOAD
                </button>
              </div>
            ))
          )}
        </div>

        <div class="mt-3 flex items-center gap-2 border-t border-outline pt-3">
          <input
            type="text"
            value={name}
            aria-label="Save name"
            class="h-12 min-w-0 flex-1 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[12px] uppercase text-on-surface"
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <button
            type="button"
            disabled={busy}
            class="min-h-[48px] shrink-0 rounded-sm bg-primary px-4 font-label text-[12px] font-semibold uppercase tracking-wider text-background disabled:opacity-50"
            onClick={() => void handleSave()}
          >
            SAVE PROJECT
          </button>
        </div>
      </section>

      <section class="flex w-[360px] shrink-0 flex-col gap-3 rounded-md border border-outline bg-surface p-4">
        <div class="border-b border-outline pb-2">
          <span class="font-label text-label uppercase tracking-wider text-on-surface">PROJECT</span>
        </div>

        {studio.recoveryNotice ? (
          <p
            role="status"
            class="rounded-sm border border-warning/50 bg-warning/10 px-3 py-2 font-label text-[12px] uppercase leading-5 tracking-wider text-warning"
          >
            {studio.recoveryNotice}
          </p>
        ) : null}

        <dl class="grid grid-cols-2 gap-2 font-code text-[12px]">
          <dt class="text-on-surface-dim">PADS</dt>
          <dd class="text-right text-on-surface">{studio.project.pads.length}</dd>
          <dt class="text-on-surface-dim">SCENES</dt>
          <dd class="text-right text-on-surface">{studio.project.scenes.length}</dd>
          <dt class="text-on-surface-dim">BPM</dt>
          <dd class="text-right text-on-surface">{studio.project.master.bpm}</dd>
          <dt class="text-on-surface-dim">SAFE LOOP</dt>
          <dd class="text-right text-on-surface">{studio.project.safeLoopPadId ?? "NONE"}</dd>
        </dl>

        <button
          type="button"
          role="switch"
          aria-checked={studio.project.reduceMotion}
          aria-label="Reduce motion"
          class={`flex min-h-[56px] items-center justify-between rounded-sm border px-4 font-label text-[12px] uppercase tracking-wider ${
            studio.project.reduceMotion
              ? "border-primary bg-primary/15 text-primary"
              : "border-outline bg-surface-raised text-on-surface"
          }`}
          onClick={() => studio.setReduceMotion(!studio.project.reduceMotion)}
        >
          <span>REDUCE MOTION</span>
          <span
            class={`flex h-6 w-11 items-center rounded-full border p-0.5 ${
              studio.project.reduceMotion ? "justify-end border-primary bg-primary/20" : "justify-start border-outline bg-background"
            }`}
          >
            <span class={`h-4 w-4 rounded-full ${studio.project.reduceMotion ? "bg-primary" : "bg-on-surface-dim"}`} />
          </span>
        </button>

        <button
          type="button"
          class="min-h-[56px] rounded-sm border border-outline bg-surface-raised px-4 font-label text-[12px] uppercase tracking-wider text-on-surface hover:border-primary"
          onClick={() => exportProject(studio)}
        >
          EXPORT JSON
        </button>
        <button
          type="button"
          class="min-h-[56px] rounded-sm border border-outline bg-surface-raised px-4 font-label text-[12px] uppercase tracking-wider text-on-surface hover:border-primary"
          onClick={() => fileRef.current?.click()}
        >
          IMPORT JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          class="hidden"
          aria-label="Import project JSON"
          onChange={(event) => void handleImport(event.currentTarget.files?.[0])}
        />

        <button
          type="button"
          class="min-h-[56px] rounded-sm border border-danger/50 bg-danger/10 px-4 font-label text-[12px] uppercase tracking-wider text-danger"
          onClick={() => studio.newProject()}
        >
          NEW PROJECT (DEMO RESET)
        </button>

        <p class="rounded-sm border border-outline bg-surface-raised px-3 py-2 font-label text-[12px] uppercase leading-5 tracking-wider text-on-surface-dim">
          AUTOSAVE ON — 2.5 S DEBOUNCE, FLUSH ON HIDE/PAGE UNLOAD
        </p>
        <p class="rounded-sm border border-outline bg-background px-3 py-2 font-label text-[12px] uppercase leading-5 tracking-wider text-on-surface-dim">
          {SNIPPET_CREDIT}
        </p>
        <p class="mt-auto rounded-sm border border-outline bg-background px-3 py-2 font-label text-[12px] uppercase leading-5 tracking-wider text-on-surface-dim">
          TRANSCRIPTION NOTICE: PRIVATE PREP OF COPYRIGHTED SONGS IS FINE; PUBLIC PERFORMANCE MAY NEED LICENSES.
        </p>
      </section>
    </main>
  );
}
