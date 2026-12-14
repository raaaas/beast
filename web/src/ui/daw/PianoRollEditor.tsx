import { useEffect, useRef, useState } from "preact/hooks";
import { midiToNoteName } from "../../synth/liveSynth";
import {
  DAW_DRUM_ROWS,
  type GsKey,
  type GsPattern,
  type GsSong,
  type KeyParamMode,
} from "../../daw/types";

interface PianoRollEditorProps {
  song: GsSong;
  pattern: GsPattern;
  playheadBeat: number;
  isPatternPlaying: boolean;
  onUpsertKey: (key: { key: number; when: number; duration: number }) => void;
  onUpdateKey: (keyId: string, patch: Partial<Omit<GsKey, "id">>) => void;
  onDeleteKey: (keyId: string) => void;
  onClearKeys: () => void;
  onUpdatePatternMeta: (patch: Partial<Pick<GsPattern, "name" | "duration" | "synthId" | "dest">>) => void;
  onAuditionMidi: (midi: number) => void;
  onTogglePlayPattern: () => void;
  onSeekPatternBeat?: (beat: number) => void;
  requestedParamMode?: KeyParamMode;
}

const MELODIC_MIN = 36; // C2
const MELODIC_MAX = 79; // G5
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

const MELODIC_ROWS: number[] = [];
for (let m = MELODIC_MAX; m >= MELODIC_MIN; m--) MELODIC_ROWS.push(m);

const KEY_PARAM_TABS: { id: KeyParamMode; label: string }[] = [
  { id: "gain", label: "Gain" },
  { id: "pan", label: "Pan" },
  { id: "lowpass", label: "Lowpass" },
  { id: "highpass", label: "Highpass" },
];

export function PianoRollEditor({
  song,
  pattern,
  playheadBeat,
  isPatternPlaying,
  onUpsertKey,
  onUpdateKey,
  onDeleteKey,
  onClearKeys,
  onUpdatePatternMeta,
  onAuditionMidi,
  onTogglePlayPattern,
  onSeekPatternBeat,
  requestedParamMode,
}: PianoRollEditorProps) {
  const [snapBeats, setSnapBeats] = useState<number>(0.25);
  const [noteLength, setNoteLength] = useState<number>(0.25);
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(null);
  const [paramMode, setParamMode] = useState<KeyParamMode>(requestedParamMode ?? "gain");
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (requestedParamMode) {
      setParamMode(requestedParamMode);
    }
  }, [requestedParamMode]);

  const stepsPerBeat = Math.round(1 / snapBeats);
  const totalCols = Math.max(4, Math.round(pattern.duration * stepsPerBeat));
  const colW =
    totalCols <= 16
      ? 56
      : snapBeats === 0.25
        ? 34
        : snapBeats === 0.5
          ? 48
          : 68;
  const keyList = Object.values(pattern.keys).sort((a, b) => a.when - b.when || a.key - b.key);
  const selectedKey = selectedKeyId ? (pattern.keys[selectedKeyId] ?? null) : null;
  const synths = Object.values(song.synths);
  const channels = Object.values(song.channels);

  const isDrums = pattern.type === "drums";
  const rowH = isDrums ? 30 : 22;
  const keyboardW = isDrums ? 108 : 68;
  const gridWidth = totalCols * colW;

  // Auto-center vertical scroll on the pattern's active note register when switching melodic patterns
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || isDrums) return;
    const notes = Object.values(pattern.keys);
    const targetMidi =
      notes.length > 0
        ? Math.round(notes.reduce((sum, k) => sum + k.key, 0) / notes.length)
        : 60;
    const rowIdx = Math.max(0, MELODIC_MAX - targetMidi);
    const targetY = Math.max(0, rowIdx * rowH - el.clientHeight / 2 + rowH);
    el.scrollTop = targetY;
  }, [pattern.id, isDrums, rowH]);

  function handleCellClick(midi: number, colIdx: number) {
    const when = colIdx * snapBeats;
    const hit = keyList.find(
      (k) => k.key === midi && Math.abs(k.when - when) < snapBeats * 0.45,
    );
    if (hit) {
      onDeleteKey(hit.id);
      if (selectedKeyId === hit.id) setSelectedKeyId(null);
      return;
    }
    onUpsertKey({
      key: midi,
      when,
      duration: isDrums ? 0.25 : Math.min(noteLength, pattern.duration - when),
    });
    onAuditionMidi(midi);
  }

  function paramValue(k: GsKey): number {
    if (paramMode === "gain") return k.gain;
    if (paramMode === "pan") return (k.pan + 1) / 2; // 0..1 visual
    if (paramMode === "lowpass") return k.lowpass;
    return k.highpass;
  }

  function setParamFromNorm(k: GsKey, norm: number) {
    const clamped = Math.max(0, Math.min(1, norm));
    if (paramMode === "gain") onUpdateKey(k.id, { gain: Math.max(0.05, clamped) });
    else if (paramMode === "pan") onUpdateKey(k.id, { pan: clamped * 2 - 1 });
    else if (paramMode === "lowpass") onUpdateKey(k.id, { lowpass: clamped });
    else onUpdateKey(k.id, { highpass: clamped });
  }

  return (
    <section
      aria-label="GridSound Piano Roll Editor"
      data-testid="daw-piano-roll"
      data-note-count={keyList.length}
      class="flex min-h-0 flex-1 flex-col bg-background overflow-hidden"
    >
      {/* Piano Roll Toolbar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline bg-surface px-3 py-2">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlayPattern}
            aria-label={isPatternPlaying ? `Stop playing pattern ${pattern.name}` : `Play pattern ${pattern.name}`}
            aria-pressed={isPatternPlaying}
            class={`flex h-7 items-center gap-1.5 rounded-sm border px-2.5 font-label text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
              isPatternPlaying
                ? "border-primary bg-primary text-[#0A0B10]"
                : "border-primary/80 bg-surface-raised text-primary hover:bg-primary hover:text-[#0A0B10]"
            }`}
          >
            <span aria-hidden="true">{isPatternPlaying ? "■" : "▶"}</span>
            <span>{isPatternPlaying ? "Stop Pattern" : "Play Pattern"}</span>
          </button>

          <span
            class="h-3 w-3 shrink-0 rounded-sm"
            style={{ backgroundColor: pattern.color }}
          />
          <input
            type="text"
            aria-label="Pattern name"
            value={pattern.name}
            onInput={(e) => onUpdatePatternMeta({ name: (e.target as HTMLInputElement).value })}
            class="w-40 rounded border border-outline bg-surface-raised px-2 py-1 font-label text-xs font-semibold text-on-surface"
          />

          {!isDrums ? (
            <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
              <span>Synth</span>
              <select
                aria-label="Pattern synth instrument"
                value={pattern.synthId}
                onChange={(e) => {
                  const synthId = (e.target as HTMLSelectElement).value;
                  const syn = song.synths[synthId];
                  onUpdatePatternMeta({
                    synthId,
                    dest: syn?.dest ?? pattern.dest,
                  });
                }}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
              >
                {synths.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
              <span>Bus</span>
              <select
                aria-label="Drum pattern mixer channel"
                value={pattern.dest}
                onChange={(e) => onUpdatePatternMeta({ dest: (e.target as HTMLSelectElement).value })}
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
              >
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
            <span>Bars</span>
            <select
              aria-label="Pattern length in bars"
              value={Math.round(pattern.duration / song.beatsPerMeasure)}
              onChange={(e) =>
                onUpdatePatternMeta({
                  duration: Number((e.target as HTMLSelectElement).value) * song.beatsPerMeasure,
                })
              }
              class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={4}>4</option>
            </select>
          </label>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-1.5 font-mono text-xs text-on-surface-dim">
            <span>Snap</span>
            <select
              aria-label="Piano roll grid snap"
              value={String(snapBeats)}
              onChange={(e) => {
                const next = Number((e.target as HTMLSelectElement).value);
                setSnapBeats(next);
                setNoteLength(next);
              }}
              class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface"
            >
              <option value="0.25">1/16</option>
              <option value="0.5">1/8</option>
              <option value="1">1/4</option>
            </select>
          </label>

          {!isDrums && selectedKey ? (
            <div class="flex items-center gap-1 border-l border-outline pl-2">
              <span class="font-mono text-xs text-on-surface-dim">
                {midiToNoteName(selectedKey.key).toUpperCase()}
              </span>
              <button
                type="button"
                aria-label="Shorten selected note"
                onClick={() =>
                  onUpdateKey(selectedKey.id, {
                    duration: Math.max(0.25, selectedKey.duration - snapBeats),
                  })
                }
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                -Len
              </button>
              <button
                type="button"
                aria-label="Extend selected note"
                onClick={() =>
                  onUpdateKey(selectedKey.id, { duration: selectedKey.duration + snapBeats })
                }
                class="rounded border border-outline bg-surface-raised px-2 py-1 font-mono text-xs text-on-surface hover:border-primary"
              >
                +Len
              </button>
              <button
                type="button"
                aria-label="Delete selected note"
                onClick={() => {
                  onDeleteKey(selectedKey.id);
                  setSelectedKeyId(null);
                }}
                class="rounded border border-danger/60 bg-surface-raised px-2 py-1 font-label text-xs text-danger hover:bg-danger hover:text-white"
              >
                Del
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onClearKeys}
            aria-label="Clear all notes in pattern"
            class="rounded border border-outline bg-surface-raised px-2 py-1 font-label text-xs text-on-surface-dim hover:border-danger hover:text-danger whitespace-nowrap shrink-0"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Main Piano / Drum Grid */}
      <div ref={scrollContainerRef} class="relative min-h-0 flex-1 overflow-auto">
        <div style={{ minWidth: `${keyboardW + gridWidth + 16}px` }}>
          {/* Step Ruler */}
          <div class="sticky top-0 z-20 flex h-6 border-b border-outline bg-surface">
            <div
              style={{ width: `${keyboardW}px` }}
              class="sticky left-0 z-30 flex shrink-0 items-center border-r border-outline bg-surface px-2 font-mono text-xs text-on-surface-dim"
            >
              {isDrums ? "909 Kit" : "Pitch"}
            </div>
            <div class="flex" style={{ width: `${gridWidth}px` }}>
              {Array.from({ length: totalCols }, (_, col) => {
                const beatPos = col * snapBeats;
                const isBeatStart = Math.abs(beatPos % 1) < 0.001;
                return (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Seek pattern playhead to step ${col + 1}`}
                    onClick={() => onSeekPatternBeat?.(beatPos)}
                    style={{ width: `${colW}px` }}
                    class={`flex items-center border-r px-1 font-mono text-xs tabular-nums hover:bg-surface-raised hover:text-primary ${
                      isBeatStart
                        ? "border-outline text-on-surface"
                        : "border-outline/30 text-on-surface-dim/50"
                    }`}
                  >
                    {isBeatStart ? `${Math.floor(beatPos) + 1}` : "·"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grid Body */}
          <div class="relative">
            {isDrums
              ? DAW_DRUM_ROWS.map((drum) => {
                  const rowNotes = keyList.filter((k) => k.key === drum.midi);
                  return (
                    <div
                      key={drum.midi}
                      style={{ height: `${rowH}px` }}
                      class="flex border-b border-outline/50"
                    >
                      <button
                        type="button"
                        aria-label={`Audition ${drum.name}`}
                        onClick={() => onAuditionMidi(drum.midi)}
                        style={{ width: `${keyboardW}px` }}
                        class="sticky left-0 z-10 flex shrink-0 items-center justify-between border-r border-outline bg-surface px-2.5 text-left hover:bg-surface-raised"
                      >
                        <span class="font-label text-xs font-semibold text-on-surface">
                          {drum.name}
                        </span>
                        <span
                          class="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: drum.color }}
                        />
                      </button>

                      <div class="relative flex" style={{ width: `${gridWidth}px` }}>
                        {Array.from({ length: totalCols }, (_, col) => {
                          const isBeat = col % stepsPerBeat === 0;
                          const hit = rowNotes.find(
                            (k) => Math.abs(k.when - col * snapBeats) < snapBeats * 0.45,
                          );
                          return (
                            <button
                              key={col}
                              type="button"
                              aria-label={`${drum.name} step ${col + 1}`}
                              aria-pressed={Boolean(hit)}
                              onClick={() => handleCellClick(drum.midi, col)}
                              style={{ width: `${colW}px` }}
                              class={`relative h-full border-r transition-colors ${
                                isBeat ? "border-outline/60" : "border-outline/25"
                              } ${Math.floor(col / stepsPerBeat) % 2 === 1 ? "bg-surface/30" : "bg-background"} hover:bg-surface-raised`}
                            >
                              {hit ? (
                                <span
                                  style={{
                                    backgroundColor: drum.color,
                                    opacity: 0.45 + hit.gain * 0.55,
                                  }}
                                  class={`absolute inset-1 rounded-sm ${
                                    hit.id === selectedKeyId ? "ring-2 ring-white" : ""
                                  }`}
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              : MELODIC_ROWS.map((midi) => {
                  const pc = midi % 12;
                  const isBlack = BLACK_PCS.has(pc);
                  const isC = pc === 0;
                  const noteName = midiToNoteName(midi).toUpperCase();
                  const rowNotes = keyList.filter((k) => k.key === midi);

                  return (
                    <div
                      key={midi}
                      style={{ height: `${rowH}px` }}
                      class="flex border-b border-outline/30"
                    >
                      <button
                        type="button"
                        aria-label={`Audition note ${noteName}`}
                        onClick={() => onAuditionMidi(midi)}
                        style={{ width: `${keyboardW}px` }}
                        class={`sticky left-0 z-10 flex shrink-0 items-center justify-between border-r border-outline px-2 font-mono text-xs ${
                          isBlack
                            ? "bg-[#0E1017] text-on-surface-dim hover:bg-surface-raised"
                            : "bg-surface-raised text-on-surface hover:bg-outline"
                        } ${isC ? "border-b border-b-primary/40 font-semibold text-primary" : ""}`}
                      >
                        <span>{noteName}</span>
                        {isBlack ? <span class="h-1.5 w-3 rounded-sm bg-background" /> : null}
                      </button>

                      <div class="relative flex" style={{ width: `${gridWidth}px` }}>
                        {Array.from({ length: totalCols }, (_, col) => {
                          const isBeat = col % stepsPerBeat === 0;
                          return (
                            <button
                              key={col}
                              type="button"
                              aria-label={`Place ${noteName} at step ${col + 1}`}
                              onClick={() => handleCellClick(midi, col)}
                              style={{ width: `${colW}px` }}
                              class={`h-full border-r ${
                                isBeat ? "border-outline/50" : "border-outline/20"
                              } ${isBlack ? "bg-[#0D0F16]" : "bg-background"} hover:bg-surface-raised/70`}
                            />
                          );
                        })}

                        {rowNotes.map((k) => {
                          const leftPx = (k.when / snapBeats) * colW;
                          const widthPx = Math.max(colW - 2, (k.duration / snapBeats) * colW - 2);
                          const isSelected = k.id === selectedKeyId;
                          return (
                            <button
                              key={k.id}
                              type="button"
                              aria-label={`Note ${noteName} at beat ${k.when + 1}, velocity ${Math.round(k.gain * 100)}%`}
                              aria-pressed={isSelected}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedKeyId(isSelected ? null : k.id);
                                onAuditionMidi(k.key);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                onDeleteKey(k.id);
                              }}
                              style={{
                                left: `${leftPx + 1}px`,
                                width: `${widthPx}px`,
                                backgroundColor: pattern.color,
                                opacity: 0.45 + k.gain * 0.55,
                              }}
                              class={`absolute top-0.5 bottom-0.5 z-10 flex items-center overflow-hidden rounded-sm px-1 font-mono text-xs font-semibold text-[#0A0B10] ${
                                isSelected ? "ring-2 ring-white" : ""
                              }`}
                            >
                              {widthPx >= 32 ? noteName : ""}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

            {/* Pattern Playhead */}
            {isPatternPlaying ? (
              <div
                class="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-primary"
                style={{ left: `${keyboardW + (playheadBeat / snapBeats) * colW}px` }}
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* GridSound Signature Per-Key Parameter Lane (Gain / Pan / Lowpass / Highpass) */}
      <div class="flex h-[96px] shrink-0 flex-col border-t border-outline bg-surface">
        <div class="flex items-center justify-between gap-2 border-b border-outline/70 px-3 py-1">
          <div class="flex items-center gap-1" role="tablist" aria-label="Per-note parameter mode">
            {KEY_PARAM_TABS.map((t) => {
              const active = paramMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setParamMode(t.id)}
                  class={`rounded px-2.5 py-0.5 font-label text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-primary text-[#0A0B10]"
                      : "text-on-surface-dim hover:bg-surface-raised hover:text-on-surface"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <span class="font-mono text-xs text-on-surface-dim">
            {keyList.length} notes · Adjust per-note {paramMode}
          </span>
        </div>

        <div class="flex flex-1 items-end gap-1.5 overflow-x-auto px-3 py-1.5">
          {keyList.length === 0 ? (
            <span class="self-center font-mono text-xs text-on-surface-dim">
              Click any grid cell above to draw notes and shape per-key {paramMode}.
            </span>
          ) : (
            keyList.slice(0, 48).map((k) => {
              const val = paramValue(k);
              const pct = Math.round(val * 100);
              const label = isDrums
                ? (DAW_DRUM_ROWS.find((d) => d.midi === k.key)?.short ?? String(k.key))
                : midiToNoteName(k.key).toUpperCase();
              return (
                <div
                  key={k.id}
                  class="flex h-full w-8 shrink-0 flex-col items-center justify-end gap-0.5"
                >
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={pct}
                    aria-label={`${label} beat ${k.when + 1} ${paramMode}`}
                    onInput={(e) =>
                      setParamFromNorm(k, Number((e.target as HTMLInputElement).value) / 100)
                    }
                    class="h-11 w-4 cursor-ns-resize accent-[var(--color-primary)]"
                    style={{ writingMode: "vertical-lr", direction: "rtl" }}
                  />
                  <span class="font-mono text-xs leading-none tabular-nums text-on-surface-dim">
                    {label.slice(0, 3)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
