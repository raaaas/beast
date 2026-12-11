import type { GsBlock, GsPattern, GsSong } from "../../daw/types";

interface ArrangementTimelineProps {
  song: GsSong;
  selectedPatternId: string;
  selectedBlockId: string | null;
  playheadBeat: number;
  isPlaying: boolean;
  onSelectBlock: (blockId: string | null, patternId?: string) => void;
  onAddBlock: (trackId: string, beat: number) => void;
  onMoveBlock: (blockId: string, trackId: string, when: number) => void;
  onResizeBlock: (blockId: string, duration: number) => void;
  onDuplicateBlock: (blockId: string) => void;
  onDeleteBlock: (blockId: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onAddTrack: () => void;
  onSeekBeat: (beat: number) => void;
  onSetSongDuration: (beats: number) => void;
}

const BEAT_PX = 34;
const HEADER_W = 148;
const ROW_H = 54;

function BlockMiniNotes({ pattern, widthPx }: { pattern: GsPattern; widthPx: number }) {
  const keys = Object.values(pattern.keys);
  if (keys.length === 0) return null;
  const minMidi = Math.min(...keys.map((k) => k.key));
  const maxMidi = Math.max(...keys.map((k) => k.key));
  const span = Math.max(6, maxMidi - minMidi + 2);
  const w = Math.max(24, widthPx - 8);

  return (
    <svg
      viewBox={`0 0 ${w} 22`}
      class="pointer-events-none h-[22px] w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {keys.map((k) => {
        const x = (k.when / Math.max(1, pattern.duration)) * w;
        const bw = Math.max(2.5, (k.duration / Math.max(1, pattern.duration)) * w);
        const y = 2 + (1 - (k.key - minMidi + 1) / span) * 16;
        return (
          <rect
            key={k.id}
            x={x}
            y={y}
            width={bw}
            height={2.8}
            rx={1}
            fill="#0A0B10"
            opacity={0.78}
          />
        );
      })}
    </svg>
  );
}

export function ArrangementTimeline({
  song,
  selectedPatternId,
  selectedBlockId,
  playheadBeat,
  isPlaying,
  onSelectBlock,
  onAddBlock,
  onMoveBlock,
  onResizeBlock,
  onDuplicateBlock,
  onDeleteBlock,
  onToggleTrackMute,
  onAddTrack,
  onSeekBeat,
  onSetSongDuration,
}: ArrangementTimelineProps) {
  const tracks = Object.values(song.tracks).sort((a, b) => a.order - b.order);
  const totalBars = Math.max(2, Math.ceil(song.duration / song.beatsPerMeasure));
  const gridWidth = song.duration * BEAT_PX;
  const selectedBlock: GsBlock | null = selectedBlockId ? (song.blocks[selectedBlockId] ?? null) : null;
  const selectedPattern = song.patterns[selectedPatternId];
  const blockCount = Object.keys(song.blocks).length;

  return (
    <section
      aria-label="Song Arrangement Timeline"
      data-testid="daw-arrangement"
      data-block-count={blockCount}
      class="flex min-h-0 flex-1 flex-col bg-background overflow-hidden"
    >
      {/* Arrangement Action Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline bg-surface px-3 py-2">
        <div class="flex flex-wrap items-center gap-3">
          <span class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
            Arrangement
          </span>
          <span class="font-mono text-xs text-on-surface-dim tabular-nums">
            {totalBars} bars · {blockCount} blocks
          </span>
          {selectedPattern ? (
            <span class="font-mono text-xs text-on-surface-dim">
              Paint: <strong class="text-on-surface">{selectedPattern.name}</strong> (click empty beat)
            </span>
          ) : null}
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          {selectedBlock ? (
            <div class="flex items-center gap-1 border-r border-outline pr-2">
              <button
                type="button"
                aria-label="Move selected block left 1 beat"
                onClick={() =>
                  onMoveBlock(selectedBlock.id, selectedBlock.trackId, Math.max(0, selectedBlock.when - 1))
                }
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                -1b
              </button>
              <button
                type="button"
                aria-label="Move selected block right 1 beat"
                onClick={() => onMoveBlock(selectedBlock.id, selectedBlock.trackId, selectedBlock.when + 1)}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                +1b
              </button>
              <button
                type="button"
                aria-label="Shorten selected block"
                onClick={() =>
                  onResizeBlock(selectedBlock.id, Math.max(1, selectedBlock.duration - 1))
                }
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                Len-
              </button>
              <button
                type="button"
                aria-label="Extend selected block"
                onClick={() => onResizeBlock(selectedBlock.id, selectedBlock.duration + 1)}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                Len+
              </button>
              <button
                type="button"
                aria-label="Duplicate selected block"
                onClick={() => onDuplicateBlock(selectedBlock.id)}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-label text-xs text-on-surface hover:border-primary"
              >
                Dup
              </button>
              <button
                type="button"
                aria-label="Delete selected block"
                onClick={() => onDeleteBlock(selectedBlock.id)}
                class="rounded border border-danger/60 bg-surface-raised px-2 py-1 font-label text-xs text-danger hover:bg-danger hover:text-white"
              >
                Remove
              </button>
            </div>
          ) : null}

          <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
            <span>Bars</span>
            <select
              aria-label="Song length in bars"
              value={totalBars}
              onChange={(e) =>
                onSetSongDuration(Number((e.target as HTMLSelectElement).value) * song.beatsPerMeasure)
              }
              class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
            >
              <option value={4}>4</option>
              <option value={8}>8</option>
              <option value={12}>12</option>
              <option value={16}>16</option>
              <option value={24}>24</option>
              <option value={32}>32</option>
            </select>
          </label>

          <button
            type="button"
            onClick={onAddTrack}
            aria-label="Add arrangement track"
            class="rounded border border-outline bg-surface-raised px-2.5 py-1 font-label text-xs text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
          >
            + Track
          </button>
        </div>
      </div>

      {/* Scrollable Timeline Canvas */}
      <div class="relative min-h-0 flex-1 overflow-auto">
        <div style={{ minWidth: `${HEADER_W + gridWidth + 24}px` }}>
          {/* Optional Arrangement Section Markers (Intro -> Build -> Drop -> Climax) */}
          {song.sections && song.sections.length > 0 ? (
            <div class="sticky top-0 z-20 flex h-7 border-b border-outline/70 bg-background">
              <div
                style={{ width: `${HEADER_W}px` }}
                class="sticky left-0 z-30 flex shrink-0 items-center border-r border-outline bg-background px-3 font-mono text-xs uppercase tracking-wider text-on-surface-dim"
              >
                Sections
              </div>
              <div class="relative flex" style={{ width: `${gridWidth}px` }}>
                {song.sections.map((sec) => {
                  const leftPx = sec.startBeat * BEAT_PX;
                  const widthPx = Math.max(BEAT_PX * 2, (sec.endBeat - sec.startBeat) * BEAT_PX);
                  const active = isPlaying && playheadBeat >= sec.startBeat && playheadBeat < sec.endBeat;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      aria-label={`Jump to section ${sec.name}`}
                      onClick={() => onSeekBeat(sec.startBeat)}
                      style={{
                        left: `${leftPx}px`,
                        width: `${widthPx}px`,
                        borderBottomColor: sec.color,
                      }}
                      class={`absolute top-0 bottom-0 flex items-center justify-between border-r border-b-2 border-r-outline/70 px-2.5 text-left transition-colors hover:bg-surface-raised ${
                        active ? "bg-surface-raised" : "bg-surface/60"
                      }`}
                    >
                      <span
                        class="truncate font-label text-xs font-semibold"
                        style={{ color: sec.color }}
                      >
                        {sec.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Ruler Row */}
          <div
            class={`sticky z-20 flex h-8 border-b border-outline bg-surface ${
              song.sections && song.sections.length > 0 ? "top-7" : "top-0"
            }`}
          >
            <div
              style={{ width: `${HEADER_W}px` }}
              class="sticky left-0 z-30 flex shrink-0 items-center border-r border-outline bg-surface px-3 font-label text-xs uppercase tracking-wider text-on-surface-dim"
            >
              Tracks
            </div>
            <div class="relative flex" style={{ width: `${gridWidth}px` }}>
              {Array.from({ length: totalBars }, (_, barIdx) => {
                const startBeat = barIdx * song.beatsPerMeasure;
                return (
                  <button
                    key={barIdx}
                    type="button"
                    aria-label={`Jump playhead to bar ${barIdx + 1}`}
                    onClick={() => onSeekBeat(startBeat)}
                    style={{ width: `${song.beatsPerMeasure * BEAT_PX}px` }}
                    class="flex h-full items-center border-r border-outline/70 px-2 font-mono text-xs tabular-nums text-on-surface-dim hover:bg-surface-raised hover:text-primary text-left"
                  >
                    {barIdx + 1}
                  </button>
                );
              })}

              {/* Loop Region Bar */}
              {song.loopA !== null && song.loopB !== null ? (
                <div
                  class="pointer-events-none absolute top-0 h-1 bg-primary/80"
                  style={{
                    left: `${song.loopA * BEAT_PX}px`,
                    width: `${Math.max(0, song.loopB - song.loopA) * BEAT_PX}px`,
                  }}
                />
              ) : null}
            </div>
          </div>

          {/* Track Rows */}
          <div class="relative">
            {tracks.map((track) => {
              const trackBlocks = Object.values(song.blocks).filter((b) => b.trackId === track.id);
              return (
                <div
                  key={track.id}
                  style={{ height: `${ROW_H}px` }}
                  class="flex border-b border-outline/70"
                >
                  {/* Sticky Track Header */}
                  <div
                    style={{ width: `${HEADER_W}px` }}
                    class="sticky left-0 z-10 flex shrink-0 items-center justify-between gap-2 border-r border-outline bg-surface px-2.5"
                  >
                    <div class="flex min-w-0 items-center gap-2">
                      <span
                        class="h-6 w-1.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: track.color, opacity: track.toggle ? 1 : 0.3 }}
                      />
                      <span
                        class={`truncate font-label text-xs font-semibold ${
                          track.toggle ? "text-on-surface" : "text-on-surface-dim line-through"
                        }`}
                      >
                        {track.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleTrackMute(track.id)}
                      aria-label={`${track.toggle ? "Mute" : "Unmute"} track ${track.name}`}
                      aria-pressed={!track.toggle}
                      class={`rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${
                        track.toggle
                          ? "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
                          : "border-warning bg-warning/20 text-warning"
                      }`}
                    >
                      M
                    </button>
                  </div>

                  {/* Track Beat Lane */}
                  <div
                    class="relative bg-background"
                    style={{ width: `${gridWidth}px` }}
                  >
                    {/* Clickable Bar/Beat Cells */}
                    <div class="absolute inset-0 flex">
                      {Array.from({ length: totalBars }, (_, barIdx) => {
                        const beatStart = barIdx * song.beatsPerMeasure;
                        return (
                          <button
                            key={barIdx}
                            type="button"
                            aria-label={`Place pattern on ${track.name} at bar ${barIdx + 1}`}
                            onClick={() => onAddBlock(track.id, beatStart)}
                            style={{ width: `${song.beatsPerMeasure * BEAT_PX}px` }}
                            class={`h-full border-r border-outline/50 transition-colors hover:bg-surface-raised/60 ${
                              barIdx % 2 === 1 ? "bg-surface/30" : ""
                            }`}
                          />
                        );
                      })}
                    </div>

                    {/* Arranged Pattern Blocks */}
                    {trackBlocks.map((blk) => {
                      const pat = song.patterns[blk.patternId];
                      if (!pat) return null;
                      const isSelected = blk.id === selectedBlockId;
                      const leftPx = blk.when * BEAT_PX;
                      const widthPx = Math.max(BEAT_PX, blk.duration * BEAT_PX);
                      return (
                        <button
                          key={blk.id}
                          type="button"
                          aria-label={`Select block ${pat.name} at beat ${blk.when + 1}`}
                          aria-pressed={isSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBlock(blk.id, pat.id);
                          }}
                          style={{
                            left: `${leftPx + 1}px`,
                            width: `${widthPx - 2}px`,
                            backgroundColor: pat.color,
                            opacity: track.toggle ? 0.92 : 0.35,
                          }}
                          class={`absolute top-1.5 bottom-1.5 z-10 flex flex-col justify-between overflow-hidden rounded px-2 py-1 text-left transition-transform active:scale-[0.99] ${
                            isSelected ? "ring-2 ring-white" : "hover:brightness-110"
                          }`}
                        >
                          <span class="truncate font-label text-xs font-semibold leading-tight text-[#0A0B10]">
                            {pat.name}
                          </span>
                          <BlockMiniNotes pattern={pat} widthPx={widthPx} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Playhead Overlay Line */}
            <div
              class={`pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] ${
                isPlaying ? "bg-primary" : "bg-on-surface/50"
              }`}
              style={{ left: `${HEADER_W + playheadBeat * BEAT_PX}px` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
