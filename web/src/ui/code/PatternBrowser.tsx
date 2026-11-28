import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  SNIPPET_CATEGORIES,
  SNIPPET_CREDIT,
  SNIPPETS,
  categoryOf,
  type SnippetRecord,
} from "../../lib/snippets";

function statusOf(snippet: SnippetRecord): "valid" | "invalid" | "network" {
  if (!snippet.offlineSafe) return "network";
  return snippet.valid ? "valid" : "invalid";
}

function disabledReason(snippet: SnippetRecord): string {
  if (!snippet.offlineSafe) return "needs external samples";
  if (!snippet.valid) return snippet.error ?? "does not validate";
  return "";
}

export function PatternBrowser({
  locked,
  onLoad,
  onClose,
}: {
  locked: boolean;
  onLoad: (text: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return SNIPPETS.filter((snippet) => {
      const snippetCategory = categoryOf(snippet);
      if (
        category &&
        snippetCategory !== category &&
        !snippetCategory.startsWith(`${category} / `)
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        snippet.name.toLowerCase().includes(needle) ||
        snippetCategory.toLowerCase().includes(needle)
      );
    });
  }, [category, query]);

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

      <div class="border-b border-outline p-2">
        <input
          ref={searchRef}
          type="search"
          value={query}
          aria-label="Search patterns"
          placeholder="search name or category"
          class="h-10 w-full rounded-sm border border-outline bg-surface-raised px-3 font-body text-[12px] text-on-surface placeholder:text-on-surface-dim"
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <p class="mt-1 font-code text-[12px] text-on-surface-dim">
          {filtered.length} / {SNIPPETS.length} patterns
        </p>
      </div>

      <div class="flex min-h-0 flex-1">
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
          {SNIPPET_CATEGORIES.map((item) => {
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

        <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p class="p-6 text-center font-label text-[12px] uppercase leading-5 text-on-surface-dim">
              NO PATTERNS MATCH
            </p>
          ) : (
            filtered.map((snippet) => {
              const status = statusOf(snippet);
              const disabled = status !== "valid" || locked;
              return (
                <button
                  key={`${snippet.path.join("/")}-${snippet.name}`}
                  type="button"
                  disabled={disabled}
                  title={disabledReason(snippet) || snippet.text}
                  aria-label={`${snippet.name}, ${categoryOf(snippet)}, ${status}`}
                  data-status={status}
                  class={`mb-1 flex w-full flex-col rounded-sm border px-2 py-1.5 text-left ${
                    disabled
                      ? "cursor-not-allowed border-outline/50 bg-surface-raised/40 opacity-55"
                      : "border-outline bg-surface-raised hover:border-primary"
                  }`}
                  onClick={() => {
                    if (!disabled) onLoad(snippet.text);
                  }}
                >
                  <span class="flex w-full items-center gap-1.5">
                    <span
                      class={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        status === "valid" ? "bg-primary" : status === "invalid" ? "bg-on-surface-dim" : "bg-warning"
                      }`}
                    />
                    <span class="truncate font-label text-[12px] uppercase text-on-surface">
                      {snippet.name}
                    </span>
                  </span>
                  <span class="truncate font-code text-[12px] text-on-surface-dim">
                    {status === "network"
                      ? "NEEDS EXTERNAL SAMPLES"
                      : status === "invalid"
                        ? "INVALID"
                        : `${categoryOf(snippet)} • ${snippet.eventsPerCycle ?? 0} EV/CYCLE`}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <p class="border-t border-outline px-3 py-2 font-label text-[12px] uppercase leading-5 text-on-surface-dim">
        {SNIPPET_CREDIT}
      </p>
    </aside>
  );
}
