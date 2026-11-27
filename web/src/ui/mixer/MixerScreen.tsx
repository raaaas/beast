import { useRef } from "preact/hooks";
import { COLUMNS } from "../../state/demoProject";
import { isChannelAudible } from "../../engine/composer";
import type { Studio } from "../studio/useStudio";
import { ChannelStrip } from "./ChannelStrip";
import { Knob } from "./Knob";
import { mixerApplyMode } from "./mixerQuantize";

function dbLabel(volume: number): string {
  return volume <= 0.001 ? "-∞" : `${(20 * Math.log10(volume)).toFixed(1)}`;
}

function filterLabel(filter: number): string {
  return filter >= 1000 ? `${(filter / 1000).toFixed(1)}k` : `${Math.round(filter)}`;
}

export function MixerScreen({ studio }: { studio: Studio }) {
  const { project } = studio;
  const anySolo = project.channels.some((channel) => channel.solo);
  const activeChannels = project.channels.filter((channel) =>
    isChannelAudible(channel, anySolo),
  ).length;

  const masterDrag = useRef(false);
  const volumeRef = useRef(project.master.volume);
  volumeRef.current = project.master.volume;

  return (
    <main class="flex min-h-0 flex-1 flex-col gap-2 p-4">
      <div class="flex shrink-0 items-center justify-between">
        <div class="flex items-center gap-3">
          <span class="font-label text-label uppercase tracking-wider text-on-surface-dim">CHANNEL STRIPS</span>
          <span
            class="rounded-full border border-outline bg-surface-raised px-3 py-1 font-code text-[12px] tabular-nums text-primary"
            data-active-channels={activeChannels}
          >
            ACTIVE {activeChannels}/8
          </span>
          {anySolo ? (
            <span class="font-label text-[12px] uppercase tracking-wider text-warning">SOLO ACTIVE</span>
          ) : null}
        </div>
        <span class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          DRAG = NOW • RELEASE = NEXT CYCLE
        </span>
      </div>

      <div class="grid min-h-0 flex-1 grid-cols-[repeat(8,minmax(0,1fr))_156px] gap-2">
        {COLUMNS.map((column) => {
          const channel = project.channels.find((item) => item.col === column.col);
          if (!channel) return null;
          return (
            <ChannelStrip
              key={column.col}
              meta={column}
              channel={channel}
              onPatch={(patch, at) => studio.updateChannel(column.col, patch, at)}
            />
          );
        })}

        <div class="flex min-h-0 flex-col items-center gap-2 rounded-md border border-primary/50 bg-surface p-3">
          <div class="w-full border-b-2 border-primary pb-1 text-center">
            <span class="font-label text-label uppercase tracking-wider text-primary">MASTER</span>
          </div>

          <label class="flex w-full items-center justify-between gap-2 rounded-sm border border-outline bg-surface-raised px-2 py-1">
            <span class="font-label text-[12px] uppercase text-on-surface-dim">BPM</span>
            <input
              type="number"
              min="40"
              max="220"
              value={project.master.bpm}
              aria-label="Master BPM"
              class="w-14 bg-transparent text-right font-code text-[13px] tabular-nums text-on-surface outline-none"
              onChange={(event) => studio.setBpm(Number(event.currentTarget.value))}
            />
          </label>

          <div class="flex items-center justify-center gap-1">
            <Knob
              label="FLT"
              value={project.master.filter}
              min={200}
              max={18000}
              log
              size={52}
              readout={filterLabel(project.master.filter)}
              onChange={(filter, dragging) => studio.updateMaster({ filter }, mixerApplyMode(dragging))}
            />
            <Knob
              label="REV"
              value={project.master.reverb}
              min={0}
              max={1}
              step={0.01}
              size={52}
              readout={`${Math.round(project.master.reverb * 100)}%`}
              onChange={(reverb, dragging) => studio.updateMaster({ reverb }, mixerApplyMode(dragging))}
            />
          </div>

          <div class="flex min-h-[130px] flex-1 flex-col items-center justify-center gap-1">
            <input
              type="range"
              class="mix-fader"
              min="0"
              max="100"
              step="0.5"
              value={Math.round(project.master.volume * 100)}
              aria-label="Master volume fader"
              onPointerDown={() => {
                masterDrag.current = true;
              }}
              onPointerUp={() => {
                masterDrag.current = false;
                studio.updateMaster({ volume: volumeRef.current }, "cycle");
              }}
              onBlur={() => {
                if (!masterDrag.current) return;
                masterDrag.current = false;
                studio.updateMaster({ volume: volumeRef.current }, "cycle");
              }}
              onInput={(event) => {
                const volume = Number(event.currentTarget.value) / 100;
                volumeRef.current = volume;
                studio.updateMaster({ volume }, mixerApplyMode(masterDrag.current));
              }}
            />
            <span class="font-code text-[12px] tabular-nums text-primary">
              {dbLabel(project.master.volume)} dB
            </span>
          </div>

          <span class="rounded-full border border-primary/40 px-2 py-0.5 font-label text-[12px] uppercase text-primary">
            LIMITER ON
          </span>
        </div>
      </div>
    </main>
  );
}
