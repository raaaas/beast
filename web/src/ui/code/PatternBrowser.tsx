import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  PATTERN_COLLECTIONS,
  categoriesFor,
  collectionById,
  loadText,
  patternsFor,
  type LibraryPattern,
  type PatternCollectionId,
} from "../../lib/patternLibrary";

function statusOf(pattern: LibraryPattern): "valid" | "invalid" | "network" {
  if (!pattern.offlineSafe) return "network";
  return pattern.valid ? "valid" : "invalid";
}

function disabledReason(pattern: LibraryPattern): string {
  if (!pattern.offlineSafe) return "needs external samples";
  if (!pattern.valid) return pattern.error ?? "does not validate";
  return "";
}

export function PatternBrowser({
  locked,
  onLoad,
  onClose,
  initialCollection = "snippets",
}: {
  locked: boolean;
  onLoad: (text: string) => void;
  onClose: () => void;
  initialCollection?: PatternCollectionId;
}) {
  const [collection, setCollection] = useState<PatternCollectionId>(initialCollection);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const list = patternsFor(collection);
  const categories = categoriesFor(collection);
  const meta = collectionById(collection);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return list.filter((pattern) => {
      if (
        category &&
        pattern.category !== category &&
        !pattern.category.startsWith(`${category} / `)
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        pattern.name.toLowerCase().includes(needle) ||
        pattern.category.toLowerCase().includes(needle)
      );
    });
  }, [category, list, query]);

  function selectCollection(next: PatternCollectionId) {
    setCollection(next);
    setCategory("");
    setQuery("");
    searchRef.current?.focus();
  }

  return (
    <aside
      aria-label="Pattern library"
      class="flex min-h-0 w-[340px] shrink-0 flex-col rounded-md border border-outline bg-surface"
    >
      <div class="flex items-center justify-between border-b border-outline px-3 py-2">
        <span class="font-label text-label uppercase tracking-wider text-on-surface">PATTERNS</span>
        <div class="flex items-center gap-2">
          {locked ? (
            <span class="rounded-full border border-warning/50 px-2 py-0.5 font-label text-[12px] uppercase text-warning">
              PAD LOCKED
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Close patterns"
            class="flex h-9 w-9 items-center justify-center rounded-sm border border-outline text-on-surface-dim hover:text-on-surface"
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Pattern collection" class="grid grid-cols-3 gap-1 border-b border-outline p-1.5">
        {PATTERN_COLLECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={collection === item.id}
            data-collection={item.id}
            class={`flex min-h-11 flex-col items-center justify-center rounded-sm border px-1 py-1 font-label text-[12px] uppercase leading-3 tracking-wider ${
              collection === item.id
                ? "border-primary bg-primary text-background"
                : "border-outline bg-surface-raised text-on-surface-dim hover:text-on-surface"
            }`}
            onClick={() => selectCollection(item.id)}
          >
            <span class="truncate">{item.short}</span>
            <span class="font-code text-[12px]">{item.total}</span>
          </button>
        ))}
      </div>

      <div class="border-b border-outline p-2">
        <input
          ref={searchRef}
          type="search"
          value={query}
          aria-label="Search patterns"
          placeholder={collection === "songs" ? "search song name" : "search name or category"}
          class="h-10 w-full rounded-sm border border-outline bg-surface-raised px-3 font-body text-[12px] text-on-surface placeholder:text-on-surface-dim"
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <div class="mt-1 flex items-center justify-between gap-2 font-code text-[12px] text-on-surface-dim">
          <span>
            {filtered.length} / {list.length} {collection === "songs" ? "songs" : "patterns"}
          </span>
          <span class="rounded-sm border border-outline px-1.5 font-label text-[12px] uppercase tracking-wider">
            {meta.source}
          </span>
        </div>
      </div>

      <div class="flex min-h-0 flex-1">
        {categories.length > 0 ? (
          <nav aria-label="Pattern categories" class="w-[132px] shrink-0 overflow-y-auto border-r border-outline p-1">
            <button
              type="button"
              aria-pressed={category === ""}
              class={`mb-1 w-full rounded-sm px-2 py-1.5 text-left font-label text-[12px] uppercase ${
                category === "" ? "bg-primary text-background" : "text-on-surface-dim hover:text-on-surface"
              }`}
              onClick={() => setCategory("")}
            >
              ALL
            </button>
            {categories.map((item) => {
              const depth = Math.max(0, item.split(" / ").length - 1);
              const label = item.split(" / ").at(-1) ?? item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={category === item}
                  title={item}
                  class={`mb-0.5 w-full truncate rounded-sm py-1 text-left font-label text-[12px] uppercase ${
                    category === item
                      ? "bg-primary text-background"
                      : "text-on-surface-dim hover:text-on-surface"
                  }`}
                  style={`padding-left:${8 + depth * 10}px;padding-right:6px`}
                  onClick={() => setCategory(item)}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        ) : null}

        <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p class="p-6 text-center font-label text-[12px] uppercase leading-5 text-on-surface-dim">
              NO PATTERNS MATCH
            </p>
          ) : (
            filtered.map((pattern) => {
              const status = statusOf(pattern);
              const disabled = status !== "valid" || locked;
              return (
                <button
                  key={pattern.key}
                  type="button"
                  disabled={disabled}
                  title={disabledReason(pattern) || pattern.name}
                  aria-label={`${pattern.name}, ${pattern.category}, ${status}, ${meta.source}`}
                  data-status={status}
                  data-kind={pattern.kind}
                  class={`mb-1 flex w-full flex-col rounded-sm border px-2 py-1.5 text-left ${
                    disabled
                      ? "cursor-not-allowed border-outline/50 bg-surface-raised/40 opacity-55"
                      : "border-outline bg-surface-raised hover:border-primary"
                  }`}
                  onClick={() => {
                    if (!disabled) onLoad(loadText(pattern));
                  }}
                >
                  <span class="flex w-full items-center gap-1.5">
                    <span
                      class={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        status === "valid" ? "bg-primary" : status === "invalid" ? "bg-on-surface-dim" : "bg-warning"
                      }`}
                    />
                    <span class="min-w-0 flex-1 truncate font-label text-[12px] uppercase text-on-surface">
                      {pattern.name}
                    </span>
                    <span class="shrink-0 font-label text-[12px] uppercase text-on-surface-dim">
                      {meta.source}
                    </span>
                  </span>
                  <span class="truncate font-code text-[12px] text-on-surface-dim">
                    {status === "network"
                      ? "NEEDS EXTERNAL SAMPLES"
                      : status === "invalid"
                        ? "INVALID"
                        : `${pattern.category} • ${pattern.eventsPerCycle ?? 0} EV/CYCLE`}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <p class="border-t border-outline px-3 py-2 font-label text-[12px] uppercase leading-5 text-on-surface-dim">
        {meta.attribution}
      </p>
    </aside>
  );
}
