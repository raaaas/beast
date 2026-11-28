import { useState } from "preact/hooks";
import type { PatternCollectionId } from "../../lib/patternLibrary";
import type { Studio } from "../studio/useStudio";
import { PadSelector } from "./PadSelector";
import { PadWorkspace } from "./PadWorkspace";
import { PatternBrowser } from "./PatternBrowser";

export function CodeScreen({
  studio,
  openPatterns = null,
  onPatternsClosed,
}: {
  studio: Studio;
  openPatterns?: PatternCollectionId | null;
  onPatternsClosed?: () => void;
}) {
  const pads = studio.project.pads;
  const [selectedId, setSelectedId] = useState(
    () => pads.find((pad) => !pad.locked)?.id ?? pads[0]?.id ?? "",
  );
  const [showPatterns, setShowPatterns] = useState(openPatterns !== null);
  const [seed, setSeed] = useState<{ padId: string; text: string } | null>(null);
  const pad = pads.find((item) => item.id === selectedId) ?? pads[0];

  if (!pad) {
    return (
      <main class="flex min-h-0 flex-1 items-center justify-center p-4">
        <p class="font-label text-label uppercase tracking-wider text-on-surface-dim">NO PADS IN PROJECT</p>
      </main>
    );
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 gap-4 p-4">
      <PadSelector
        pads={pads}
        selectedId={pad.id}
        playingIds={studio.selection.target}
        onSelect={setSelectedId}
      />
      {showPatterns ? (
        <PatternBrowser
          initialCollection={openPatterns ?? "snippets"}
          locked={pad.locked}
          onLoad={(text) => {
            if (pad.locked) return;
            setSeed({ padId: pad.id, text });
            studio.flash("PATTERN LOADED — RUN TO APPLY");
          }}
          onClose={() => {
            setShowPatterns(false);
            onPatternsClosed?.();
          }}
        />
      ) : null}
      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <div class="flex shrink-0 justify-end">
          <button
            type="button"
            aria-expanded={showPatterns}
            class="h-10 rounded-sm border border-outline bg-surface-raised px-4 font-label text-[12px] uppercase tracking-wider text-on-surface hover:border-primary"
            onClick={() => {
              if (showPatterns) {
                setShowPatterns(false);
                onPatternsClosed?.();
              } else {
                setShowPatterns(true);
              }
            }}
          >
            PATTERNS
          </button>
        </div>
        <PadWorkspace key={pad.id} pad={pad} studio={studio} seed={seed} />
      </div>
    </main>
  );
}
