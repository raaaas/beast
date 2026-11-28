// Full-screen pad editor: library browser (audition + assign) on the left,
// live pad settings on the right. Every change calls onUpdate → updatePad →
// saveLayout, and playing loop pads restart so edits are heard immediately.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { LPCategory, LPPad, LPSampleDef } from "../../launchpad/types";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { CATEGORIES, getLibrary, getSample } from "../../launchpad/library";

const SWATCHES = [
  "#ff2e9a",
  "#ff3b4e",
  "#ff7a1a",
  "#ffb020",
  "#b6ff3b",
  "#00e68a",
  "#22e4ff",
  "#4d7cff",
  "#9b6bff",
  "#f2f3f8",
];

function fmtDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "—";
  return `${seconds.toFixed(2)}s`;
}

export function PadEditor({
  pad,
  clipboard,
  userSamples,
  onImport,
  onDeleteUserSample,
  onUpdate,
  onCopy,
  onPaste,
  onClear,
  onClose,
}: {
  pad: LPPad;
  clipboard: Partial<LPPad> | null;
  /** samples the user imported (MY SOUNDS) */
  userSamples: LPSampleDef[];
  onImport: (files: File[]) => Promise<{ imported: number; failed: number }>;
  onDeleteUserSample: (id: string) => void;
  onUpdate: (patch: Partial<LPPad>) => void;
  onCopy: () => void;
  onPaste: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const library = useMemo(() => getLibrary(), []);
  const [category, setCategory] = useState<LPCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(0);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const errorTimer = useRef(0);

  const userIds = useMemo(() => new Set(userSamples.map((sample) => sample.id)), [userSamples]);

  const assigned = useMemo<LPSampleDef | null>(() => {
    if (!pad.sampleId) return null;
    try {
      return (getSample(pad.sampleId) as LPSampleDef | undefined) ?? null;
    } catch {
      return null;
    }
  }, [pad.sampleId]);

  const samples = useMemo(() => {
    // user samples may also live in the engine's library — merge + dedupe by id
    const pool = category === "user" ? userSamples : [...library];
    for (const sample of userSamples) {
      if (category !== "user" && !pool.some((existing) => existing.id === sample.id)) pool.push(sample);
    }
    const needle = search.trim().toLowerCase();
    return pool.filter(
      (sample) =>
        (category === "all" || sample.category === category) &&
        (needle === "" || sample.name.toLowerCase().includes(needle)),
    );
  }, [library, userSamples, category, search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => () => {
    window.clearTimeout(copiedTimer.current);
    window.clearTimeout(errorTimer.current);
  }, []);

  function chooseSample(sample: LPSampleDef) {
    void getLaunchpadEngine().preview(sample); // audition + assign in one tap
    onUpdate({
      sampleId: sample.id,
      color: sample.color,
      label: sample.name.slice(0, 10).toUpperCase(),
    });
  }

  function flashError(message: string) {
    setImportError(message);
    window.clearTimeout(errorTimer.current);
    errorTimer.current = window.setTimeout(() => setImportError(null), 2600);
  }

  async function handleImport(files: FileList | null) {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      const result = await onImport(Array.from(files));
      if (result.failed > 0) {
        flashError(`${result.failed} FILE${result.failed === 1 ? "" : "S"} FAILED TO IMPORT`);
      }
    } catch {
      flashError("IMPORT FAILED"); // never let a bad file crash the editor
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = ""; // allow re-picking the same file
    }
  }

  function deleteUserSample(sample: LPSampleDef) {
    if (!window.confirm(`Delete "${sample.name}" from MY SOUNDS?`)) return;
    if (pad.sampleId === sample.id) onUpdate({ sampleId: null, label: "" });
    onDeleteUserSample(sample.id);
  }

  function unassign() {
    onUpdate({ sampleId: null, label: "" });
  }

  function handleCopy() {
    onCopy();
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 1200);
  }

  const num = (value: string) => Number(value);

  return (
    <div
      class="lp-editor"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit pad ${pad.index + 1}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div class="lp-editor-sheet">
        <div class="lp-editor-head">
          <div class="min-w-0">
            <div class="lp-editor-title">
              PAD {pad.index + 1}
              {pad.label ? ` — ${pad.label}` : ""}
            </div>
            <div class="lp-editor-sub">
              {assigned ? assigned.name : "NO SAMPLE"} · {pad.mode.toUpperCase()} ·{" "}
              {pad.quantize.toUpperCase()}
            </div>
          </div>
          <button type="button" class="lp-close" aria-label="Close pad editor" onClick={onClose}>
            ✕
          </button>
        </div>

        <div class="lp-editor-body">
          {/* ---- library browser ---- */}
          <div class="lp-library">
            <div class="lp-cats" role="tablist" aria-label="Sample categories">
              <button
                type="button"
                class="lp-cat"
                data-active={category === "all" ? "true" : undefined}
                onClick={() => setCategory("all")}
              >
                ALL
              </button>
              {CATEGORIES.filter((cat) => cat.id !== "user").map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  class="lp-cat"
                  data-active={category === cat.id ? "true" : undefined}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
              <button
                type="button"
                class="lp-cat"
                data-active={category === "user" ? "true" : undefined}
                onClick={() => setCategory("user")}
              >
                MY SOUNDS
              </button>
            </div>
            <div class="lp-search">
              <input
                type="text"
                placeholder="Search sounds…"
                value={search}
                onInput={(event) => setSearch(event.currentTarget.value)}
                aria-label="Search samples"
              />
            </div>
            {category === "user" ? (
              <div class="lp-import">
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  accept="audio/*"
                  class="lp-import-input"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => void handleImport(event.currentTarget.files)}
                />
                <button
                  type="button"
                  class="lp-abtn"
                  disabled={importing}
                  onClick={() => fileInput.current?.click()}
                >
                  {importing ? "IMPORTING…" : "+ IMPORT AUDIO"}
                </button>
                {importError ? (
                  <div class="lp-import-error" role="alert">
                    {importError}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div class="lp-list">
              {assigned ? (
                <button
                  type="button"
                  class="lp-item"
                  data-assigned="true"
                  style={`--item-color:${pad.color}`}
                  onClick={unassign}
                >
                  <span class="lp-item-name">NONE — UNASSIGN</span>
                  <span class="lp-item-meta">CLEAR</span>
                </button>
              ) : null}
              {samples.map((sample) => {
                const isAssigned = pad.sampleId === sample.id;
                const isUser = userIds.has(sample.id);
                return (
                  <div
                    key={sample.id}
                    class="lp-item-row"
                    data-user={isUser ? "true" : undefined}
                  >
                    <button
                      type="button"
                      class="lp-item"
                      data-assigned={isAssigned ? "true" : undefined}
                      style={`--item-color:${sample.color}`}
                      onClick={() => chooseSample(sample)}
                    >
                      <span class="lp-item-name">
                        {isAssigned ? "▶ " : ""}
                        {sample.name}
                      </span>
                      <span class="lp-item-meta">{fmtDuration(sample.duration)}</span>
                    </button>
                    {isUser ? (
                      <button
                        type="button"
                        class="lp-item-del"
                        aria-label={`Delete ${sample.name}`}
                        onClick={() => deleteUserSample(sample)}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {samples.length === 0 ? (
                <div class="lp-item-name px-1 py-3 text-on-surface-dim">
                  {category === "user" && !importing ? "NO SOUNDS YET — IMPORT AUDIO" : "NO MATCHES"}
                </div>
              ) : null}
            </div>
          </div>

          {/* ---- pad settings ---- */}
          <div class="lp-settings">
            <div class="lp-field">
              <div class="lp-field-head">
                <span>LABEL</span>
                <output>{pad.label.length}/10</output>
              </div>
              <input
                type="text"
                maxLength={10}
                value={pad.label}
                onInput={(event) =>
                  onUpdate({ label: event.currentTarget.value.toUpperCase().slice(0, 10) })
                }
                aria-label="Pad label"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>MODE</span>
              </div>
              <div class="lp-seg">
                {(["loop", "oneshot", "hold"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-active={pad.mode === mode ? "true" : undefined}
                    onClick={() => onUpdate({ mode })}
                  >
                    {mode.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>QUANTIZE</span>
              </div>
              <div class="lp-seg">
                {(["bar", "half", "beat", "off"] as const).map((quantize) => (
                  <button
                    key={quantize}
                    type="button"
                    data-active={pad.quantize === quantize ? "true" : undefined}
                    onClick={() => onUpdate({ quantize })}
                  >
                    {quantize.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>GAIN</span>
                <output>{pad.gain.toFixed(2)}</output>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.01}
                value={pad.gain}
                onInput={(event) => onUpdate({ gain: num(event.currentTarget.value) })}
                aria-label="Pad gain"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>PITCH</span>
                <output>{pad.pitch > 0 ? `+${pad.pitch}` : pad.pitch} ST</output>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={pad.pitch}
                onInput={(event) => onUpdate({ pitch: num(event.currentTarget.value) })}
                aria-label="Pad pitch in semitones"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>PAN</span>
                <output>
                  {pad.pan === 0 ? "C" : pad.pan < 0 ? `L ${Math.round(-pad.pan * 100)}` : `R ${Math.round(pad.pan * 100)}`}
                </output>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.01}
                value={pad.pan}
                onInput={(event) => onUpdate({ pan: num(event.currentTarget.value) })}
                aria-label="Pad pan"
              />
              <div class="lp-field-scale" aria-hidden="true">
                <span>L</span>
                <span>R</span>
              </div>
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>CUTOFF</span>
                <output>{Math.round(pad.cutoff * 100)}%</output>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={pad.cutoff}
                onInput={(event) => onUpdate({ cutoff: num(event.currentTarget.value) })}
                aria-label="Pad filter cutoff"
              />
              <div class="lp-seg" aria-label="Filter type">
                <button
                  type="button"
                  data-active={pad.filterType !== "hp" ? "true" : undefined}
                  onClick={() => onUpdate({ filterType: "lp" })}
                >
                  LOWPASS
                </button>
                <button
                  type="button"
                  data-active={pad.filterType === "hp" ? "true" : undefined}
                  onClick={() => onUpdate({ filterType: "hp" })}
                >
                  HIGHPASS
                </button>
              </div>
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>DECAY</span>
                <output>{pad.decay <= 0 ? "OFF" : `${pad.decay.toFixed(2)}s`}</output>
              </div>
              <input
                type="range"
                min={0}
                max={4}
                step={0.05}
                value={pad.decay}
                onInput={(event) => onUpdate({ decay: num(event.currentTarget.value) })}
                aria-label="Pad decay gate in seconds, zero is off"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>REVERB SEND</span>
                <output>{Math.round(pad.reverb * 100)}%</output>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={pad.reverb}
                onInput={(event) => onUpdate({ reverb: num(event.currentTarget.value) })}
                aria-label="Pad reverb send"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>DELAY SEND</span>
                <output>{Math.round(pad.delay * 100)}%</output>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={pad.delay}
                onInput={(event) => onUpdate({ delay: num(event.currentTarget.value) })}
                aria-label="Pad delay send"
              />
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>REVERSE</span>
                <output>{pad.reverse ? "ON" : "OFF"}</output>
              </div>
              <div class="lp-seg">
                <button
                  type="button"
                  data-active={pad.reverse ? "true" : undefined}
                  onClick={() => onUpdate({ reverse: true })}
                >
                  ON
                </button>
                <button
                  type="button"
                  data-active={!pad.reverse ? "true" : undefined}
                  onClick={() => onUpdate({ reverse: false })}
                >
                  OFF
                </button>
              </div>
            </div>

            <div class="lp-field">
              <div class="lp-field-head">
                <span>COLOR</span>
              </div>
              <div class="lp-swatches">
                {SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    class="lp-swatch"
                    data-active={pad.color.toLowerCase() === color ? "true" : undefined}
                    style={`background:${color};--swatch-color:${color}`}
                    aria-label={`Pad color ${color}`}
                    onClick={() => onUpdate({ color })}
                  />
                ))}
              </div>
            </div>

            <div class="lp-editor-actions">
              <button type="button" class="lp-abtn" onClick={handleCopy}>
                {copied ? "COPIED ✓" : "COPY PAD"}
              </button>
              {clipboard ? (
                <button type="button" class="lp-abtn" onClick={onPaste}>
                  PASTE
                </button>
              ) : null}
              <button type="button" class="lp-abtn" data-danger="true" onClick={onClear}>
                CLEAR PAD
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
