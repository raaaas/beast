import { useMemo, useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import {
  WALZER_DOCS,
  type ParsedWalzerSong,
  type WalzerDocEntry,
} from "../../walzer/compiler";
import { WALZER_TEMPLATES } from "../../walzer/templates";

interface WalzerEditorProps {
  code: string;
  parsed: ParsedWalzerSong;
  playing: boolean;
  onChange: (next: string) => void;
  onToggleFormat: () => void;
  onPlay: () => void;
  onStop: () => void;
  onPushToPad: () => void;
  activePadName?: string;
}

const TOKEN_RE =
  /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^_?[A-Za-z][A-Za-z0-9_]*(?=\s*:)|\.(?:during|intensity|duck|gain|lpf|lpq|hpf|room|delay|delaytime|distort|fast|slow|jux|s|note)\b|\b(?:import|from|const|export|default|song|setcpm|stack)\b|\b(?:s|note)(?=\())/g;

function renderHighlightedLine(line: string, lineIdx: number): JSX.Element {
  if (line.length === 0) {
    return (
      <div key={lineIdx} class="min-h-[1.6em]">
        {" "}
      </div>
    );
  }
  const parts: JSX.Element[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(line)) !== null) {
    const idx = match.index;
    const token = match[0];
    if (idx > cursor) {
      parts.push(<span key={`${lineIdx}-p-${cursor}`}>{line.slice(cursor, idx)}</span>);
    }

    let cls = "text-on-surface";
    if (token.startsWith("//")) {
      cls = "text-[#64748b] italic";
    } else if (token.startsWith('"') || token.startsWith("'")) {
      cls = "text-[#fbbf24]";
    } else if (token.startsWith(".")) {
      cls = "text-[#22d3ee]";
    } else if (idx === 0 && line.slice(token.length).trimStart().startsWith(":")) {
      cls = "text-[#b6ff3b] font-semibold";
    } else if (token === "s" || token === "note") {
      cls = "text-[#38bdf8] font-semibold";
    } else {
      cls = "text-[#d946ef] font-semibold";
    }

    parts.push(
      <span key={`${lineIdx}-t-${idx}`} class={cls}>
        {token}
      </span>,
    );
    cursor = idx + token.length;
  }

  if (cursor < line.length) {
    parts.push(<span key={`${lineIdx}-tail`}>{line.slice(cursor)}</span>);
  }

  return (
    <div key={lineIdx} class="min-h-[1.6em]">
      {parts}
    </div>
  );
}

const QUICK_SNIPPETS: { label: string; insert: string }[] = [
  { label: '.during("1-16")', insert: '.during("1-16")' },
  { label: ".intensity(0.5)", insert: ".intensity(0.5)" },
  { label: ".duck(0.55)", insert: ".duck(0.55)" },
  { label: ".lpf(1200)", insert: ".lpf(1200)" },
  { label: ".lpq(12)", insert: ".lpq(12)" },
  { label: ".delay(0.35)", insert: ".delay(0.35)" },
  { label: ".room(0.45)", insert: ".room(0.45)" },
  { label: ".distort(0.35)", insert: ".distort(0.35)" },
  { label: ".fast(2)", insert: ".fast(2)" },
];

export function WalzerEditor({
  code,
  parsed,
  playing,
  onChange,
  onToggleFormat,
  onPlay,
  onStop,
  onPushToPad,
  activePadName,
}: WalzerEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLDivElement | null>(null);
  const [activeDoc, setActiveDoc] = useState<WalzerDocEntry>(WALZER_DOCS[0]!);

  const lines = useMemo(() => code.split(/\r?\n/), [code]);
  const errorLines = useMemo(() => {
    const map = new Map<number, string>();
    for (const d of parsed.diagnostics) {
      map.set(d.line, d.message);
    }
    return map;
  }, [parsed.diagnostics]);

  const highlightedLines = useMemo(
    () => lines.map((line, i) => renderHighlightedLine(line, i)),
    [lines],
  );

  function syncScroll() {
    if (!textareaRef.current || !preRef.current) return;
    preRef.current.scrollTop = textareaRef.current.scrollTop;
    preRef.current.scrollLeft = textareaRef.current.scrollLeft;
  }

  function detectTokenAtCursor() {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? 0;
    const slice = code.slice(Math.max(0, pos - 16), Math.min(code.length, pos + 16));
    const found = WALZER_DOCS.find((doc) =>
      new RegExp(`\\b${doc.token}\\b`).test(slice),
    );
    if (found) setActiveDoc(found);
  }

  function insertSnippet(snippet: string) {
    const el = textareaRef.current;
    if (!el) {
      onChange(code + snippet);
      return;
    }
    const start = el.selectionStart ?? code.length;
    const end = el.selectionEnd ?? code.length;
    const next = code.slice(0, start) + snippet + code.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  }

  return (
    <section
      aria-label="Walzer live code editor"
      class="flex min-h-[250px] shrink-0 flex-1 flex-col overflow-hidden rounded-sm border border-outline bg-[#0b0d14]"
    >
      {/* Toolbar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline bg-surface px-3 py-2">
        <div class="flex flex-wrap items-center gap-2">
          <select
            aria-label="Load Walzer club template"
            class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-xs text-on-surface focus:border-primary focus:outline-none"
            value=""
            onChange={(e) => {
              const id = (e.target as HTMLSelectElement).value;
              const tpl = WALZER_TEMPLATES.find((t) => t.id === id);
              if (tpl) onChange(tpl.code);
            }}
          >
            <option value="">Load Club Template...</option>
            {WALZER_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.genre.toUpperCase()})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleFormat}
            title="Switch between Walzer Labels and ES Module syntax"
            class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
          >
            SYNTAX: {parsed.format === "labels" ? "LABELS" : "MODULE"}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={onPushToPad}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
          >
            PUSH TO PAD{activePadName ? ` (${activePadName})` : ""}
          </button>

          {playing ? (
            <button
              type="button"
              onClick={onStop}
              class="h-8 rounded-sm bg-rose-500 px-4 font-label text-[11px] font-bold uppercase tracking-wider text-white hover:bg-rose-400"
            >
              STOP
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlay}
              class="h-8 rounded-sm bg-primary px-4 font-label text-[11px] font-bold uppercase tracking-wider text-[#0a0b10] hover:brightness-110"
            >
              RUN LIVE
            </button>
          )}
        </div>
      </div>

      {/* Autocomplete / Quick Walzer Modifier Bar */}
      <div class="flex items-center gap-1.5 overflow-x-auto border-b border-outline/60 bg-background/70 px-3 py-1.5">
        <span class="shrink-0 font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
          INSERT:
        </span>
        {QUICK_SNIPPETS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => insertSnippet(item.insert)}
            onMouseEnter={() => {
              const token = item.label.replace(/^\./, "").replace(/\(.*$/, "");
              const doc = WALZER_DOCS.find((d) => d.token === token);
              if (doc) setActiveDoc(doc);
            }}
            class="shrink-0 rounded-sm border border-outline/80 bg-surface px-2 py-0.5 font-mono text-[11px] text-cyan-300 hover:border-primary hover:text-primary"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Syntax Highlighted Editor Surface */}
      <div class="relative flex min-h-[190px] flex-1 overflow-hidden">
        {/* Line number gutter */}
        <div
          aria-hidden="true"
          class="w-10 shrink-0 select-none border-r border-outline/50 bg-[#090b12] py-3 text-right font-mono text-[12px] leading-[1.6] text-on-surface-dim/60"
        >
          {lines.map((_, idx) => {
            const lineNo = idx + 1;
            const hasErr = errorLines.has(lineNo);
            return (
              <div
                key={lineNo}
                class={`pr-2 ${hasErr ? "bg-rose-500/20 font-bold text-rose-400" : ""}`}
              >
                {lineNo}
              </div>
            );
          })}
        </div>

        {/* Highlighted JSX layer + transparent editable textarea */}
        <div class="relative flex-1 overflow-hidden">
          <div
            ref={preRef}
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre p-3 font-mono text-[12px] leading-[1.6] text-on-surface"
          >
            {highlightedLines}
          </div>
          <textarea
            ref={textareaRef}
            aria-label="Walzer song code"
            spellcheck={false}
            value={code}
            onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
            onScroll={syncScroll}
            onKeyUp={detectTokenAtCursor}
            onClick={detectTokenAtCursor}
            class="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-mono text-[12px] leading-[1.6] text-transparent caret-primary selection:bg-primary/25 focus:outline-none"
          />
        </div>
      </div>

      {/* Inline Diagnostics & Hover Reference Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-outline bg-surface px-3 py-1.5">
        {parsed.diagnostics.length > 0 ? (
          <div class="flex items-center gap-2 text-xs text-rose-300">
            <span class="font-label text-[10px] font-bold uppercase tracking-wider text-rose-400">
              LINE {parsed.diagnostics[0]!.line}
            </span>
            <span class="font-mono text-[11px]">{parsed.diagnostics[0]!.message}</span>
          </div>
        ) : (
          <div class="flex items-center gap-2 min-w-0">
            <span class="shrink-0 font-mono text-[11px] font-semibold text-cyan-300">
              {activeDoc.signature}
            </span>
            <span class="truncate text-[11px] text-on-surface-dim">{activeDoc.summary}</span>
          </div>
        )}
        <span class="font-mono text-[10px] text-on-surface-dim">
          {parsed.tracks.length} tracks · {parsed.bpm} BPM
        </span>
      </div>
    </section>
  );
}
