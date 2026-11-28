import { useState } from "preact/hooks";
import type { PatternCollectionId } from "../../lib/patternLibrary";
import { AiScreen } from "../ai/AiScreen";
import { CodeScreen } from "../code/CodeScreen";
import { LibraryScreen } from "../library/LibraryScreen";
import { MixerScreen } from "../mixer/MixerScreen";
import { LaunchpadView } from "../launchpad/LaunchpadView";
import { NavRail, type ScreenTab } from "../play/NavRail";
import { PlayView } from "../play/PlayView";
import { TransportBar } from "../play/TransportBar";
import { SetScreen } from "../set/SetScreen";
import type { Studio } from "./useStudio";
import "./studio.css";

export function StudioShell({ studio, initialTab = "pads" }: { studio: Studio; initialTab?: ScreenTab }) {
  const [tab, setTab] = useState<ScreenTab>(initialTab);
  const [patternsRequested, setPatternsRequested] = useState<PatternCollectionId | null>(null);

  function changeTab(next: ScreenTab) {
    setPatternsRequested(null);
    setTab(next);
  }

  return (
    <div
      class="relative flex h-screen min-h-[640px] w-full flex-col overflow-hidden bg-background text-body text-on-surface"
      data-reduce-motion={studio.project.reduceMotion ? "true" : "false"}
    >
      <TransportBar
        bpm={studio.project.master.bpm}
        cycle={studio.clock.cycle}
        pos={studio.clock.pos}
        volume={studio.project.master.volume}
        status={studio.status}
        transport={studio.transport}
        latencyMs={studio.latencyMs}
        onBpm={studio.setBpm}
        onVolume={(volume) => studio.updateMaster({ volume }, "now")}
        onPanic={() => void studio.panic()}
        onTouch={() => void studio.ensureAudio()}
        onStop={studio.stop}
        onPause={() => void studio.pause()}
        onResume={() => void studio.resume()}
      />

      <div class="flex min-h-0 flex-1">
        <NavRail active={tab} onChange={changeTab} />
        <div class="relative flex min-h-0 min-w-0 flex-1">
          <div
            key={tab}
            class={`min-h-0 min-w-0 flex-1 ${tab === "ai" ? "hidden" : "screen-fade flex"}`}
          >
            {tab === "pads" ? <LaunchpadView /> : null}
            {tab === "play" ? <PlayView studio={studio} /> : null}
            {tab === "code" ? (
              <CodeScreen
                studio={studio}
                openPatterns={patternsRequested}
                onPatternsClosed={() => setPatternsRequested(null)}
              />
            ) : null}
            {tab === "library" ? <LibraryScreen /> : null}
            {tab === "mixer" ? <MixerScreen studio={studio} /> : null}
            {tab === "set" ? <SetScreen studio={studio} /> : null}
          </div>
          <div class={`min-h-0 min-w-0 flex-1 ${tab === "ai" ? "screen-fade flex" : "hidden"}`}>
            <AiScreen studio={studio} />
          </div>
        </div>
      </div>

      {studio.message ? (
        <div class="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-outline bg-surface-raised px-4 py-2 font-label text-[12px] uppercase tracking-wider text-on-surface">
          {studio.message}
        </div>
      ) : null}
    </div>
  );
}
