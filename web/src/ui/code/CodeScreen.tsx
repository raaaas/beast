import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import type { PatternCollectionId } from "../../lib/patternLibrary";
import { getLaunchpadAnalyser } from "../../launchpad/engine";
import { getLiveSynthAnalyser } from "../../synth/liveSynth";
import {
  appendWalzerTrack,
  compileWalzerToStrudel,
  parseWalzerSong,
  removeWalzerTrack,
  toggleTrackMute,
  toggleWalzerFormat,
  updateTrackDuring,
  updateTrackGain,
} from "../../walzer/compiler";
import { WALZER_TEMPLATES } from "../../walzer/templates";
import type { Studio } from "../studio/useStudio";
import type { ScaleId } from "../studio/ProKeyboard";
import { SynthLabTab } from "../studio/SynthLabTab";
import { MusicBuilderTab } from "../studio/MusicBuilderTab";
import { SoundboardFxTab } from "../studio/SoundboardFxTab";
import { WalzerStage3D } from "../walzer/WalzerStage3D";
import { WalzerEditor } from "../walzer/WalzerEditor";
import { WalzerTimeline } from "../walzer/WalzerTimeline";
import { SoundBoardPalette } from "../walzer/SoundBoardPalette";

type StudioTabId = "walzer" | "synth" | "builder" | "soundboard";

const STUDIO_TABS: { id: StudioTabId; label: string; badge: string }[] = [
  { id: "walzer", label: "WALZER & 3D", badge: "CODE + STAGE" },
  { id: "synth", label: "SYNTH LAB", badge: "4 ENGINES" },
  { id: "builder", label: "MUSIC BUILDER", badge: "DRUMS + ROLL" },
  { id: "soundboard", label: "SOUNDBOARD & FX", badge: "XY KAOSS" },
];

export function CodeScreen({
  studio,
  walzerCode,
  onWalzerCodeChange,
}: {
  studio: Studio;
  openPatterns?: PatternCollectionId | null;
  onPatternsClosed?: () => void;
  walzerCode?: string;
  onWalzerCodeChange?: (next: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<StudioTabId>("walzer");
  const [internalCode, setInternalCode] = useState<string>(() => WALZER_TEMPLATES[0]!.code);
  const code = walzerCode ?? internalCode;
  const setCode = useCallback(
    (next: string) => {
      if (onWalzerCodeChange) onWalzerCodeChange(next);
      else setInternalCode(next);
    },
    [onWalzerCodeChange],
  );

  const [intensity, setIntensity] = useState(0.85);
  const [walzerPlaying, setWalzerPlaying] = useState(false);
  const [show3D, setShow3D] = useState(true);
  const [rootPc, setRootPc] = useState(5); // F
  const [scaleId, setScaleId] = useState<ScaleId>("phrygian");

  const pads = studio.project.pads;
  const [targetPadId, setTargetPadId] = useState(
    () => pads.find((p) => !p.locked)?.id ?? pads[0]?.id ?? "",
  );
  const targetPad = pads.find((p) => p.id === targetPadId) ?? pads[0];

  const parsed = useMemo(() => parseWalzerSong(code), [code]);
  const activeBar = ((Math.floor(studio.clock.cycle) % Math.max(1, parsed.totalBars)) + 1);

  const getAnalysers = useCallback(
    () => [getLaunchpadAnalyser(), getLiveSynthAnalyser()],
    [],
  );

  // Stop local playing badge if global transport stops
  useEffect(() => {
    if (studio.transport === "stopped") {
      setWalzerPlaying(false);
    }
  }, [studio.transport]);

  function runWalzerLive() {
    if (!targetPad) return;
    if (parsed.diagnostics.some((d) => d.severity === "error")) {
      studio.flash(`FIX SYNTAX ON LINE ${parsed.diagnostics[0]!.line} FIRST`);
      return;
    }
    const strudel = compileWalzerToStrudel(parsed, { intensity, useAllBars: true });
    studio.setBpm(parsed.bpm);
    studio.runPad(targetPad, strudel, "now", false);
    setWalzerPlaying(true);
    studio.flash(`WALZER LIVE @ ${parsed.bpm} BPM (${parsed.tracks.filter((t) => !t.muted).length} TRACKS)`);
  }

  function stopWalzerLive() {
    studio.stop();
    setWalzerPlaying(false);
  }

  function pushToPad() {
    if (!targetPad) return;
    if (targetPad.locked) {
      studio.flash("SELECTED PAD IS LOCKED — PICK ANOTHER PAD");
      return;
    }
    const strudel = compileWalzerToStrudel(parsed, { intensity, useAllBars: true });
    studio.updatePad(targetPad.id, {
      code: strudel,
      label: parsed.title.slice(0, 10).toUpperCase(),
    });
    studio.flash(`SAVED "${parsed.title}" TO PAD ${targetPad.label}`);
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-4">
      {/* Unified 4-Tab Studio Header */}
      <header class="flex flex-wrap items-center justify-between gap-2 border-b border-outline pb-2.5">
        <div role="tablist" aria-label="Studio workspace tabs" class="flex flex-wrap items-center gap-1.5">
          {STUDIO_TABS.map((t) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(t.id)}
                class={`flex h-9 items-center gap-2 rounded-sm border px-3 font-label text-xs font-semibold uppercase tracking-wider transition-colors ${
                  selected
                    ? "border-primary bg-primary text-[#0a0b10]"
                    : "border-outline bg-surface text-on-surface-dim hover:border-outline/80 hover:text-on-surface"
                }`}
              >
                <span>{t.label}</span>
                <span
                  class={`hidden text-[9px] sm:inline ${
                    selected ? "text-[#0a0b10]/75" : "text-on-surface-dim/75"
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          {activeTab === "walzer" ? (
            <button
              type="button"
              onClick={() => setShow3D((v) => !v)}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              {show3D ? "HIDE 3D STAGE" : "SHOW 3D STAGE"}
            </button>
          ) : null}

          <label class="flex items-center gap-1.5">
            <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
              STAGE PAD:
            </span>
            <select
              aria-label="Target stage pad"
              value={targetPadId}
              onChange={(e) => setTargetPadId((e.target as HTMLSelectElement).value)}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-mono text-xs text-on-surface"
            >
              {pads.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.group}){p.locked ? " [LOCK]" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {/* TAB 1: WALZER CODE, 3D STAGE, TIMELINE & SOUND BOARD */}
      {activeTab === "walzer" ? (
        <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto lg:grid lg:grid-cols-[1fr_268px] lg:overflow-hidden">
          <div class="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {show3D ? (
              <WalzerStage3D
                tracks={parsed.tracks}
                bpm={parsed.bpm}
                playing={walzerPlaying || studio.transport === "running"}
                intensity={intensity}
                activeBar={activeBar}
                getAnalysers={getAnalysers}
              />
            ) : null}

            <WalzerEditor
              code={code}
              parsed={parsed}
              playing={walzerPlaying}
              onChange={setCode}
              onToggleFormat={() => setCode(toggleWalzerFormat(code))}
              onPlay={runWalzerLive}
              onStop={stopWalzerLive}
              onPushToPad={pushToPad}
              activePadName={targetPad?.label}
            />

            <WalzerTimeline
              tracks={parsed.tracks}
              totalBars={parsed.totalBars}
              activeBar={activeBar}
              intensity={intensity}
              onIntensityChange={(v) => {
                setIntensity(v);
                if (walzerPlaying && targetPad) {
                  const strudel = compileWalzerToStrudel(parsed, { intensity: v, useAllBars: true });
                  studio.runPad(targetPad, strudel, "cycle", true);
                }
              }}
              onToggleMute={(trackName) => setCode(toggleTrackMute(code, trackName))}
              onUpdateDuring={(trackName, start, end) =>
                setCode(updateTrackDuring(code, trackName, start, end))
              }
              onUpdateGain={(trackName, gain) => setCode(updateTrackGain(code, trackName, gain))}
              onRemoveTrack={(trackName) => setCode(removeWalzerTrack(code, trackName))}
            />
          </div>

          <SoundBoardPalette
            onAddTrack={(block) => {
              setCode(appendWalzerTrack(code, block.trackName, block.expr));
              studio.flash(`ADDED "${block.label}" TO WALZER CODE`);
            }}
          />
        </div>
      ) : null}

      {/* TAB 2: SYNTH & SOUND DESIGN LAB */}
      {activeTab === "synth" ? (
        <SynthLabTab
          bpm={studio.project.master.bpm}
          rootPc={rootPc}
          scaleId={scaleId}
          onRootChange={setRootPc}
          onScaleChange={setScaleId}
          onExportToWalzer={(trackName, expr) => {
            setCode(appendWalzerTrack(code, trackName, expr));
            setActiveTab("walzer");
            studio.flash(`EXPORTED ${trackName.toUpperCase()} PATCH TO WALZER CODE`);
          }}
          onToast={studio.flash}
        />
      ) : null}

      {/* TAB 3: BEAT & MELODY MUSIC BUILDER */}
      {activeTab === "builder" ? (
        <MusicBuilderTab
          bpm={studio.project.master.bpm}
          rootPc={rootPc}
          scaleId={scaleId}
          onRootChange={setRootPc}
          onScaleChange={setScaleId}
          onSyncToWalzer={(tracks) => {
            let next = code;
            for (const t of tracks) {
              next = appendWalzerTrack(next, t.name, t.expr);
            }
            setCode(next);
            setActiveTab("walzer");
            studio.flash(`SYNCED ${tracks.length} BUILDER TRACKS TO WALZER`);
          }}
          onToast={studio.flash}
        />
      ) : null}

      {/* TAB 4: LIVE SOUNDBOARD & MACRO FX RACK */}
      {activeTab === "soundboard" ? (
        <SoundboardFxTab
          onAddWalzerBlock={(block) => {
            setCode(appendWalzerTrack(code, block.trackName, block.expr));
            studio.flash(`ADDED "${block.label}" TO WALZER CODE`);
          }}
          onToast={studio.flash}
        />
      ) : null}
    </main>
  );
}
