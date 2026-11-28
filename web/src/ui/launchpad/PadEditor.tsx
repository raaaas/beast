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
  onUpdate,
  onCopy,
  onPaste,
  onClear,
  onClose,
}: {
  pad: LPPad;
  clipboard: Partial<LPPad> | null;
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

  const assigned = useMemo<LPSampleDef | null>(() => {
    if (!pad.sampleId) return null;
    try {
      return (getSample(pad.sampleId) as LPSampleDef | undefined) ?? null;
    } catch {
      return null;
    }
  }, [pad.sampleId]);

  const samples = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return library.filter(
      (sample) =>
        (category === "all" || sample.category === category) &&
        (needle === "" || sample.name.toLowerCase().includes(needle)),
    );
  }, [library, category, search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  function chooseSample(sample: LPSampleDef) {
    void getLaunchpadEngine().preview(sample); // audition + assign in one tap
    onUpdate({
      sampleId: sample.id,
      color: sample.color,
      label: sample.name.slice(0, 10).toUpperCase(),
    });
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
              {CATEGORIES.map((cat) => (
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
                return (
                  <button
                    key={sample.id}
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
                );
              })}
              {samples.length === 0 ? (
                <div class="lp-item-name px-1 py-3 text-on-surface-dim">NO MATCHES</div>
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
