import { SNIPPET_CATEGORIES, SNIPPET_CREDIT, SNIPPETS } from "../../lib/snippets";

const TOTAL = SNIPPETS.length;
const OFFLINE_SAFE = SNIPPETS.filter((snippet) => snippet.offlineSafe).length;
const VALID = SNIPPETS.filter((snippet) => snippet.valid).length;
const CATEGORIES = SNIPPET_CATEGORIES.length;

export function PatternCollectionCard({ onOpenCode }: { onOpenCode: () => void }) {
  return (
    <section aria-label="Pattern collections" class="shrink-0">
      <div class="mb-2 flex items-baseline justify-between gap-3">
        <h2 class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          PATTERN COLLECTIONS
        </h2>
        <span class="rounded-full border border-primary/40 px-2 py-0.5 font-label text-[12px] uppercase tracking-wider text-primary">
          CODE MUSIC
        </span>
      </div>

      <article class="rounded-md border border-outline bg-surface p-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-display text-[28px] font-bold leading-8 text-on-surface">
              Strudel Snippets
            </h3>
            <p class="mt-1 max-w-[62ch] font-code text-[13px] leading-6 text-on-surface-dim">
              Drums, bass, synthesis, harmony, effects and full tracks — vendored and validated
              offline. Load one into the selected pad draft, then RUN to apply.
            </p>
          </div>
          <span class="shrink-0 rounded-sm border border-outline bg-surface-raised px-2 py-1 font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
            AGPL-3.0
          </span>
        </div>

        <dl class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="PATTERNS" value={TOTAL} />
          <Stat label="OFFLINE-SAFE" value={OFFLINE_SAFE} />
          <Stat label="VALIDATED" value={VALID} />
          <Stat label="CATEGORIES" value={CATEGORIES} />
        </dl>

        <button
          type="button"
          class="mt-4 min-h-[56px] w-full rounded-sm bg-primary px-6 font-label text-label font-semibold uppercase tracking-wider text-background transition-transform active:scale-[0.99] sm:w-auto"
          onClick={onOpenCode}
        >
          OPEN IN CODE
        </button>

        <p class="mt-3 font-label text-[12px] uppercase leading-5 tracking-wider text-on-surface-dim">
          {SNIPPET_CREDIT}
        </p>
      </article>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div class="rounded-sm border border-outline bg-background/50 px-3 py-2">
      <dt class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">{label}</dt>
      <dd class="font-display text-[22px] font-bold leading-7 text-on-surface">{value}</dd>
    </div>
  );
}
