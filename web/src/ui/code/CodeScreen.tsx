import { useState } from "preact/hooks";
import type { Studio } from "../studio/useStudio";
import { PadSelector } from "./PadSelector";
import { PadWorkspace } from "./PadWorkspace";

export function CodeScreen({ studio }: { studio: Studio }) {
  const pads = studio.project.pads;
  const [selectedId, setSelectedId] = useState(
    () => pads.find((pad) => !pad.locked)?.id ?? pads[0]?.id ?? "",
  );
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
      <PadWorkspace key={pad.id} pad={pad} studio={studio} />
    </main>
  );
}
