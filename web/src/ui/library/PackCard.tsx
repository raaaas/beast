import { useState } from "preact/hooks";
import { packNotice, type StoredPack } from "../../lib/pack";

export interface PackCardProps {
  pack: StoredPack;
  onGenerate: (pack: StoredPack) => void;
  onRemove: (pack: StoredPack) => void;
  busy?: boolean;
}

export function PackCard({ pack, onGenerate, onRemove, busy = false }: PackCardProps) {
  const [showGrid, setShowGrid] = useState(false);
  const manifest = pack.manifest;
  return (
    <article class="flex flex-col gap-2 rounded-md border border-outline bg-surface p-3">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="truncate font-display text-[20px] font-bold text-on-surface">
            {manifest.title || manifest.slug}
          </h2>
          <p class="font-code text-[12px] text-on-surface-dim">
            {manifest.artist || "UNKNOWN ARTIST"} • {Number(manifest.bpm.toFixed(1))} BPM • {manifest.key} • {manifest.bars} BARS
          </p>
        </div>
        <span class="shrink-0 rounded-full border border-outline bg-surface-raised px-2 py-1 font-label text-[12px] uppercase text-primary">
          {manifest.loops.length} LOOPS
        </span>
      </div>

      <div class="flex flex-wrap gap-1">
        {manifest.stems.map((stem) => (
          <span key={stem} class="rounded-sm border border-outline px-2 py-0.5 font-label text-[12px] uppercase text-on-surface-dim">
            {stem}
          </span>
        ))}
        <span class="rounded-sm border border-outline px-2 py-0.5 font-code text-[12px] text-on-surface-dim">
          {new Date(pack.importedAt).toLocaleString()}
        </span>
      </div>

      <p class="truncate font-label text-[12px] uppercase tracking-wider text-warning" title={packNotice(pack)}>
        {packNotice(pack)}
      </p>

      <div class="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          class="h-9 rounded-sm bg-primary px-3 font-label text-[12px] font-bold uppercase text-background disabled:opacity-50"
          onClick={() => onGenerate(pack)}
        >
          GENERATE PADS
        </button>
        <button
          type="button"
          class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[12px] uppercase text-on-surface"
          onClick={() => setShowGrid((value) => !value)}
        >
          {showGrid ? "HIDE GRID" : "GRID.TXT"}
        </button>
        <button
          type="button"
          aria-label={`Remove ${manifest.title || manifest.slug}`}
          class="ml-auto h-9 rounded-sm border border-danger/40 bg-danger/10 px-3 font-label text-[12px] uppercase text-danger"
          onClick={() => onRemove(pack)}
        >
          REMOVE
        </button>
      </div>

      {showGrid ? (
        <pre class="max-h-56 overflow-auto rounded-sm border border-outline bg-background p-2 font-code text-[12px] leading-5 text-on-surface-dim">
          {pack.grid || "NO GRID.TXT IN PACK"}
        </pre>
      ) : null}
    </article>
  );
}
