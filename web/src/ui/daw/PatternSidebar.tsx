import type { GsPattern, GsSong, GsSynth } from "../../daw/types";

interface PatternSidebarProps {
  song: GsSong;
  selectedPatternId: string;
  selectedSynthId: string;
  playingPatternId: string | null;
  onSelectPattern: (patternId: string) => void;
  onPlayPattern: (patternId: string) => void;
  onSelectSynth: (synthId: string) => void;
  onAddPattern: (type: "synth" | "drums") => void;
  onClonePattern: (patternId: string) => void;
  onDeletePattern: (patternId: string) => void;
  onAddSynth: () => void;
}

function PatternMiniPreview({ pattern }: { pattern: GsPattern }) {
  const keys = Object.values(pattern.keys);
  if (keys.length === 0) {
    return (
      <div class="flex h-7 items-center justify-center rounded border border-dashed border-outline/70 bg-background/60 font-mono text-xs text-on-surface-dim">
        Empty
      </div>
    );
  }
  const minMidi = Math.min(...keys.map((k) => k.key));
  const maxMidi = Math.max(...keys.map((k) => k.key));
  const span = Math.max(6, maxMidi - minMidi + 2);

  return (
    <svg
      viewBox="0 0 120 26"
      class="h-7 w-full rounded bg-background/80"
      aria-hidden="true"
    >
      {keys.map((k) => {
        const x = (k.when / Math.max(1, pattern.duration)) * 116 + 2;
        const w = Math.max(3, (k.duration / Math.max(1, pattern.duration)) * 116);
        const normY = 1 - (k.key - minMidi + 1) / span;
        const y = 3 + normY * 18;
        return (
          <rect
            key={k.id}
            x={x}
            y={y}
            width={w}
            height={3.2}
            rx={1}
            fill={pattern.color}
            opacity={0.45 + k.gain * 0.55}
          />
        );
      })}
    </svg>
  );
}

export function PatternSidebar({
  song,
  selectedPatternId,
  selectedSynthId,
  playingPatternId,
  onSelectPattern,
  onPlayPattern,
  onSelectSynth,
  onAddPattern,
  onClonePattern,
  onDeletePattern,
  onAddSynth,
}: PatternSidebarProps) {
  const patterns = Object.values(song.patterns);
  const synths: GsSynth[] = Object.values(song.synths);
  const canDeletePattern = patterns.length > 1;

  return (
    <aside
      aria-label="Patterns and Synths browser"
      class="flex w-[256px] shrink-0 flex-col border-r border-outline bg-surface overflow-hidden"
    >
      {/* Synths Section */}
      <div class="flex flex-col border-b border-outline">
        <div class="flex items-center justify-between px-3 py-2 border-b border-outline/60">
          <h2 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface-dim">
            Synths ({synths.length})
          </h2>
          <button
            type="button"
            onClick={onAddSynth}
            aria-label="Add new synth"
            class="rounded border border-outline bg-surface-raised px-2 py-1 font-label text-xs text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
          >
            + Synth
          </button>
        </div>

        <div class="flex max-h-[152px] flex-col gap-1 overflow-y-auto p-2">
          {synths.map((syn) => {
            const active = syn.id === selectedSynthId;
            return (
              <button
                key={syn.id}
                type="button"
                onClick={() => onSelectSynth(syn.id)}
                aria-pressed={active}
                class={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "border-primary bg-surface-raised text-on-surface"
                    : "border-outline/70 bg-background/50 text-on-surface-dim hover:border-outline hover:text-on-surface"
                }`}
              >
                <span class="flex min-w-0 items-center gap-2">
                  <span
                    class="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: syn.color }}
                  />
                  <span class="truncate font-label text-xs font-semibold">{syn.name}</span>
                </span>
                <span class="shrink-0 font-mono text-xs tabular-nums text-on-surface-dim">
                  {syn.oscillators.length} osc
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Patterns Section */}
      <div class="flex min-h-0 flex-1 flex-col">
        <div class="flex items-center justify-between gap-1 px-2.5 py-2 border-b border-outline/60">
          <h2 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface-dim whitespace-nowrap">
            Patterns ({patterns.length})
          </h2>
          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onAddPattern("synth")}
              aria-label="Add synth pattern"
              class="rounded border border-outline bg-surface-raised px-1.5 py-1 font-label text-xs text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
            >
              + Synth
            </button>
            <button
              type="button"
              onClick={() => onAddPattern("drums")}
              aria-label="Add drum pattern"
              class="rounded border border-outline bg-surface-raised px-1.5 py-1 font-label text-xs text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
            >
              + Drum
            </button>
          </div>
        </div>

        <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
          {patterns.map((pat) => {
            const active = pat.id === selectedPatternId;
            const noteCount = Object.keys(pat.keys).length;
            const bars = Math.max(1, Math.round(pat.duration / song.beatsPerMeasure));
            return (
              <div
                key={pat.id}
                class={`flex flex-col gap-1.5 rounded border p-2 transition-colors ${
                  active
                    ? "border-primary bg-surface-raised"
                    : "border-outline/70 bg-background/50 hover:border-outline"
                }`}
              >
                <div class="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectPattern(pat.id)}
                    aria-pressed={active}
                    class="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: pat.color }}
                    />
                    <span class="truncate font-label text-xs font-semibold text-on-surface">
                      {pat.name}
                    </span>
                  </button>
                  <span class="shrink-0 font-mono text-xs tabular-nums text-on-surface-dim">
                    {bars}b
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPattern(pat.id)}
                  aria-label={`Open ${pat.name} in Piano Roll`}
                  class="block w-full text-left"
                >
                  <PatternMiniPreview pattern={pat} />
                </button>

                <div class="flex items-center justify-between gap-1 text-xs text-on-surface-dim">
                  <span class="font-mono tabular-nums">
                    {pat.type === "drums" ? "909" : "Synth"} · {noteCount} notes
                  </span>
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onPlayPattern(pat.id)}
                      aria-label={playingPatternId === pat.id ? `Stop ${pat.name}` : `Play ${pat.name}`}
                      aria-pressed={playingPatternId === pat.id}
                      class={`rounded border px-1.5 py-0.5 font-label text-xs font-semibold transition-colors ${
                        playingPatternId === pat.id
                          ? "border-primary bg-primary text-[#0A0B10]"
                          : "border-primary/60 text-primary hover:bg-primary hover:text-[#0A0B10]"
                      }`}
                    >
                      {playingPatternId === pat.id ? "Stop" : "Play"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onClonePattern(pat.id)}
                      aria-label={`Clone ${pat.name}`}
                      class="rounded border border-outline/80 px-1.5 py-0.5 font-label text-xs text-on-surface-dim hover:border-primary hover:text-on-surface"
                    >
                      Clone
                    </button>
                    {canDeletePattern ? (
                      <button
                        type="button"
                        onClick={() => onDeletePattern(pat.id)}
                        aria-label={`Delete ${pat.name}`}
                        class="rounded border border-outline/80 px-1.5 py-0.5 font-label text-xs text-on-surface-dim hover:border-danger hover:text-danger"
                      >
                        Del
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
