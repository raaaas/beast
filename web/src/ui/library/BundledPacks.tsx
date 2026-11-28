import { BUNDLED_PACKS, type BundledPack } from "../../lib/bundledPacks.gen";

export function BundledPacks({
  importedSlugs,
  busy,
  onImport,
}: {
  importedSlugs: ReadonlySet<string>;
  busy: boolean;
  onImport: (pack: BundledPack) => void;
}) {
  return (
    <section aria-label="Bundled packs" class="shrink-0 rounded-md border border-outline bg-surface p-3">
      <div class="mb-2 flex items-baseline justify-between gap-3">
        <h2 class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">BUNDLED PACKS</h2>
        <span class="font-code text-[12px] text-on-surface-dim">{BUNDLED_PACKS.length} AVAILABLE</span>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {BUNDLED_PACKS.map((pack) => {
          const imported = importedSlugs.has(pack.slug);
          return (
            <button
              key={pack.file}
              type="button"
              disabled={busy || imported}
              title={pack.title}
              aria-label={`Import ${pack.title}`}
              class={`min-h-11 rounded-sm border px-3 py-2 text-left font-label text-[12px] uppercase leading-4 tracking-wider ${
                imported
                  ? "border-outline/50 bg-surface-raised/40 text-on-surface-dim"
                  : "border-outline bg-surface-raised text-on-surface hover:border-primary"
              } disabled:cursor-not-allowed`}
              onClick={() => onImport(pack)}
            >
              <span class="block font-bold">{imported ? "IMPORTED" : `IMPORT ${pack.loops} ${pack.short}`}</span>
              <span class="block truncate text-[12px] text-on-surface-dim">{pack.title}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
