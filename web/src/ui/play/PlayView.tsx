import { MasterPanel } from "./MasterPanel";
import { PadGrid } from "./PadGrid";
import type { Studio } from "../studio/useStudio";
import "./play.css";

export function PlayView({ studio }: { studio: Studio }) {
  return (
    <main class="flex min-h-0 flex-1 gap-4 p-4">
      <PadGrid
        project={studio.project}
        selection={studio.selection}
        pos={studio.clock.pos}
        onPad={studio.tapPad}
        onEmpty={() => studio.flash("EMPTY PAD — CREATING PADS ARRIVES IN M2b")}
        onMute={(col) => {
          const channel = studio.project.channels.find((item) => item.col === col);
          studio.updateChannel(col, { muted: !(channel?.muted ?? false) }, "cycle");
        }}
        onScene={studio.launchScene}
      />
      <MasterPanel
        master={studio.project.master}
        onMaster={(patch) => studio.updateMaster(patch, "now")}
      />
    </main>
  );
}
