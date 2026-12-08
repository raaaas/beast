import { useState } from "preact/hooks";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { getSample } from "../../launchpad/library";
import { SOUNDBOARD_BLOCKS, type SoundBoardBlock } from "../../walzer/templates";

const CATEGORIES: ("All" | SoundBoardBlock["category"])[] = [
  "All",
  "Drums",
  "Bass",
  "Acid",
  "Psy FX",
  "Stabs",
];

interface SoundBoardPaletteProps {
  onAddTrack: (block: SoundBoardBlock) => void;
}

async function auditionSample(sampleId: string) {
  const eng = getLaunchpadEngine();
  if (!eng.isReady()) await eng.init();
  await eng.resume();
  const sample = getSample(sampleId);
  if (sample) eng.preview(sample, 0.85);
}

export function SoundBoardPalette({ onAddTrack }: SoundBoardPaletteProps) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");

  const filtered =
    category === "All"
      ? SOUNDBOARD_BLOCKS
      : SOUNDBOARD_BLOCKS.filter((b) => b.category === category);

  return (
    <aside
      aria-label="Walzer sound board palette"
      class="flex flex-col rounded-sm border border-outline bg-surface"
    >
      <div class="flex items-center justify-between border-b border-outline px-3 py-2">
        <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
          SOUND BOARD PALETTE
        </h3>
        <span class="font-mono text-[10px] text-on-surface-dim">Tap to audition · + to add</span>
      </div>

      <div class="flex gap-1 overflow-x-auto border-b border-outline/60 px-2 py-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            class={`shrink-0 rounded-sm px-2 py-1 font-label text-[10px] font-semibold uppercase tracking-wider ${
              category === cat
                ? "bg-primary text-[#0a0b10]"
                : "bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div class="grid grid-cols-1 gap-1.5 overflow-y-auto p-2 sm:grid-cols-2 lg:grid-cols-1">
        {filtered.map((block) => (
          <div
            key={block.id}
            class="flex items-center justify-between gap-2 rounded-sm border border-outline/70 bg-background/70 px-2.5 py-2 hover:border-primary/60"
          >
            <button
              type="button"
              onClick={() => void auditionSample(block.previewSampleId)}
              class="flex min-w-0 flex-1 items-center gap-2 text-left"
              title="Audition club sound"
            >
              <span
                class="h-6 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: block.color }}
              />
              <div class="min-w-0">
                <div class="truncate font-label text-xs font-semibold text-on-surface">
                  {block.label}
                </div>
                <div class="font-mono text-[10px] uppercase text-on-surface-dim">
                  {block.genre} · {block.category}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onAddTrack(block)}
              class="h-7 shrink-0 rounded-sm border border-primary/60 bg-primary/15 px-2.5 font-label text-[10px] font-bold uppercase tracking-wider text-primary hover:bg-primary hover:text-[#0a0b10]"
            >
              + LAYER
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}
