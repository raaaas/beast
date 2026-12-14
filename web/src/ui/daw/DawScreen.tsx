import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { buildMidiFile } from "../../audio/midiExport";
import {
  addBlock,
  addChannel,
  addEffect,
  addOscillator,
  addPattern,
  addSynth,
  addTrack,
  clearPatternKeys,
  clonePattern,
  createHistory,
  dawSongToMidiSpecs,
  dawSongToWalzer,
  deleteBlock,
  deleteKey,
  deletePattern,
  duplicateBlock,
  moveBlock,
  parseGsSong,
  pushHistory,
  redoHistory,
  removeEffect,
  removeOscillator,
  replacePresent,
  resizeBlock,
  serializeGsSong,
  setSongBpm,
  setSongDuration,
  toggleTrackMute,
  undoHistory,
  updateChannel,
  updateEffect,
  updateKey,
  updateOscillator,
  updatePatternMeta,
  updateSynthEnv,
  updateSynthFilter,
  updateSynthLfo,
  updateSynthMeta,
  upsertKey,
  type DawHistory,
} from "../../daw/actions";
import { dawAudioEngine } from "../../daw/audioEngine";
import { createMidnightHorizonSong, DAW_TEMPLATES } from "../../daw/presets";
import type { DawPlaybackMode, GsSong, KeyParamMode } from "../../daw/types";
import type { Studio } from "../studio/useStudio";
import { ArrangementTimeline } from "./ArrangementTimeline";
import { DawMixerPanel } from "./DawMixerPanel";
import { DemoShowcasePanel } from "./DemoShowcasePanel";
import { PatternSidebar } from "./PatternSidebar";
import { PianoRollEditor } from "./PianoRollEditor";
import { SynthPanel } from "./SynthPanel";

type DawWorkspaceView = "showcase" | "arrange" | "pianoroll" | "synth" | "mixer";

const STORAGE_KEY = "beast.gridsound.daw.v4";

function loadInitialSong(): GsSong {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return parseGsSong(raw);
  } catch {
    // fallback to flagship Midnight Horizon studio demo
  }
  return createMidnightHorizonSong();
}

function resolveTemplateId(songId: string): string {
  if (songId === "gs-midnight-horizon-124") return "midnight";
  if (songId === "gs-velvet-lounge-116") return "velvet";
  if (songId === "gs-psy2026-140") return "psy2026";
  if (songId === "gs-berlin-136") return "berlin";
  if (songId === "gs-goa-142") return "goa";
  if (songId === "gs-dub-124") return "dub";
  return "midnight";
}

function resolveInitialView(): DawWorkspaceView {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("autostart") === "1") return "arrange";
  } catch {
    // ignore URL errors in non-browser test envs
  }
  return "showcase";
}

function formatBeatCounter(beat: number, beatsPerMeasure: number): string {
  const bar = Math.floor(beat / beatsPerMeasure) + 1;
  const beatInBar = Math.floor(beat % beatsPerMeasure) + 1;
  const subStep = Math.floor((beat % 1) * 4) + 1;
  return `${String(bar).padStart(2, "0")}:${beatInBar}.${subStep}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface DawScreenProps {
  studio: Studio;
  onSendToWalzer: (code: string, bpm: number) => void;
}

export function DawScreen({ studio, onSendToWalzer }: DawScreenProps) {
  const [history, setHistory] = useState<DawHistory>(() => createHistory(loadInitialSong()));
  const song = history.present;

  const [view, setView] = useState<DawWorkspaceView>(() => resolveInitialView());
  const [playbackMode, setPlaybackMode] = useState<DawPlaybackMode>("song");
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [exportingWav, setExportingWav] = useState(false);
  const [templateId, setTemplateId] = useState(() => resolveTemplateId(song.id));
  const [requestedParamMode, setRequestedParamMode] = useState<KeyParamMode | undefined>(undefined);

  const [selectedPatternId, setSelectedPatternId] = useState<string>(
    () => Object.keys(song.patterns)[0] ?? "",
  );
  const [selectedSynthId, setSelectedSynthId] = useState<string>(
    () => Object.keys(song.synths)[0] ?? "",
  );
  const [selectedChannelId, setSelectedChannelId] = useState<string>("main");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activePattern = song.patterns[selectedPatternId] ?? Object.values(song.patterns)[0]!;
  const activeSynth = song.synths[selectedSynthId] ?? Object.values(song.synths)[0];

  const commit = useCallback((updater: (cur: GsSong) => GsSong) => {
    setHistory((h) => pushHistory(h, updater(h.present)));
  }, []);

  const commitLive = useCallback((updater: (cur: GsSong) => GsSong) => {
    setHistory((h) => replacePresent(h, updater(h.present)));
  }, []);

  // Sync song state to audio engine & persist to localStorage
  useEffect(() => {
    dawAudioEngine.syncSong(song);
    dawAudioEngine.setMode(playbackMode, activePattern?.id ?? "");
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeGsSong(song));
    } catch {
      // ignore storage quota errors
    }
  }, [song, playbackMode, activePattern?.id]);

  // Subscribe to playhead beat ticks and external playing state changes (e.g. global Stop/focus switch)
  useEffect(() => {
    const offBeat = dawAudioEngine.subscribeBeat((beat) => {
      setPlayheadBeat(beat);
    });
    const offPlaying = dawAudioEngine.subscribePlaying((playing) => {
      setIsPlaying(playing);
    });
    return () => {
      offBeat();
      offPlaying();
    };
  }, []);

  // Sync initial DAW song BPM to top TransportBar on mount, then follow manual user BPM edits
  const initialBpmRef = useRef(song.bpm);
  const pendingStudioBpmRef = useRef<number | null>(song.bpm);
  const lastGlobalBpm = useRef(studio.project.master.bpm);
  const { setBpm: setStudioBpm } = studio;
  useEffect(() => {
    pendingStudioBpmRef.current = initialBpmRef.current;
    setStudioBpm(initialBpmRef.current);
  }, [setStudioBpm]);

  useEffect(() => {
    const nextBpm = studio.project.master.bpm;
    if (pendingStudioBpmRef.current !== null) {
      if (nextBpm === pendingStudioBpmRef.current) {
        pendingStudioBpmRef.current = null;
        lastGlobalBpm.current = nextBpm;
      }
      return;
    }
    if (nextBpm !== lastGlobalBpm.current) {
      lastGlobalBpm.current = nextBpm;
      commitLive((s) => setSongBpm(s, nextBpm));
    }
  }, [studio.project.master.bpm, commitLive]);

  // Register panic/stop handler with BEAST shell (depend only on memoized registerPanicHandler!)
  const { registerPanicHandler } = studio;
  useEffect(() => {
    const unregister = registerPanicHandler(() => {
      dawAudioEngine.stop();
      setIsPlaying(false);
    });
    return () => {
      unregister();
      dawAudioEngine.stop();
    };
  }, [registerPanicHandler]);

  function handlePlayToggle() {
    if (isPlaying) {
      dawAudioEngine.stop();
      setIsPlaying(false);
      return;
    }
    studio.setBpm(song.bpm);
    lastGlobalBpm.current = song.bpm;
    dawAudioEngine.start(
      song,
      playbackMode,
      activePattern?.id ?? "",
      playbackMode === "pattern" ? 0 : playheadBeat,
    );
    setIsPlaying(true);
  }

  function handleTogglePatternPlay(targetPatternId?: string) {
    const patId = targetPatternId ?? activePattern?.id ?? "";
    if (!patId) return;

    const alreadyPlayingThisPattern =
      isPlaying && playbackMode === "pattern" && activePattern?.id === patId;
    if (alreadyPlayingThisPattern) {
      dawAudioEngine.stop();
      setIsPlaying(false);
      return;
    }

    setSelectedPatternId(patId);
    const pat = song.patterns[patId];
    if (pat && pat.type === "synth" && song.synths[pat.synthId]) {
      setSelectedSynthId(pat.synthId);
    }
    setPlaybackMode("pattern");
    studio.setBpm(song.bpm);
    lastGlobalBpm.current = song.bpm;
    dawAudioEngine.start(song, "pattern", patId, 0);
    setPlayheadBeat(0);
    setIsPlaying(true);
  }

  function handleViewChange(nextView: DawWorkspaceView) {
    setView(nextView);
    if (nextView === "pianoroll") {
      setPlaybackMode("pattern");
    } else if (nextView === "arrange" || nextView === "showcase") {
      setPlaybackMode("song");
    }
  }

  function handleStop() {
    dawAudioEngine.stop();
    setIsPlaying(false);
    setPlayheadBeat(playbackMode === "pattern" ? 0 : (song.loopA ?? 0));
  }

  function handlePlayShowcaseToggle() {
    if (isPlaying && playbackMode === "song") {
      dawAudioEngine.stop();
      setIsPlaying(false);
      return;
    }
    setPlaybackMode("song");
    studio.setBpm(song.bpm);
    lastGlobalBpm.current = song.bpm;
    dawAudioEngine.start(song, "song", activePattern?.id ?? "", playheadBeat);
    setIsPlaying(true);
  }

  function handleJumpToSection(startBeat: number) {
    setPlaybackMode("song");
    setPlayheadBeat(startBeat);
    studio.setBpm(song.bpm);
    lastGlobalBpm.current = song.bpm;
    dawAudioEngine.start(song, "song", activePattern?.id ?? "", startBeat);
    setIsPlaying(true);
  }

  function handleTemplateChange(nextId: string, preservePlayback = false) {
    const tpl = DAW_TEMPLATES.find((t) => t.id === nextId);
    if (!tpl) return;
    const wasPlaying = preservePlayback && isPlaying;
    dawAudioEngine.stop();
    const nextSong = tpl.create();
    const firstPatId = Object.keys(nextSong.patterns)[0] ?? "";
    setTemplateId(nextId);
    setHistory(createHistory(nextSong));
    setSelectedPatternId(firstPatId);
    setSelectedSynthId(Object.keys(nextSong.synths)[0] ?? "");
    setSelectedChannelId("main");
    setSelectedBlockId(null);
    setPlayheadBeat(0);
    setPlaybackMode("song");
    pendingStudioBpmRef.current = nextSong.bpm;
    studio.setBpm(nextSong.bpm);
    lastGlobalBpm.current = nextSong.bpm;
    if (wasPlaying) {
      dawAudioEngine.start(nextSong, "song", firstPatId, 0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
    studio.flash(`LOADED STUDIO DEMO: ${nextSong.name.toUpperCase()}`);
  }

  function handleExportGs() {
    const json = serializeGsSong(song);
    const slug = song.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    triggerDownload(new Blob([json], { type: "application/json" }), `${slug}.gs`);
    studio.flash(`EXPORTED ${slug.toUpperCase()}.GS`);
  }

  function handleImportGsFile(file: File | undefined) {
    if (!file) return;
    void file.text().then((text) => {
      try {
        const loaded = parseGsSong(text);
        dawAudioEngine.stop();
        setIsPlaying(false);
        setHistory(createHistory(loaded));
        setSelectedPatternId(Object.keys(loaded.patterns)[0] ?? "");
        setSelectedSynthId(Object.keys(loaded.synths)[0] ?? "");
        setSelectedChannelId("main");
        setSelectedBlockId(null);
        studio.setBpm(loaded.bpm);
        lastGlobalBpm.current = loaded.bpm;
        studio.flash(`IMPORTED .GS PROJECT: ${loaded.name.toUpperCase()}`);
      } catch (err) {
        studio.flash(err instanceof Error ? err.message.toUpperCase() : "INVALID .GS FILE");
      }
    });
  }

  async function handleExportWav() {
    if (exportingWav) return;
    setExportingWav(true);
    try {
      const wavBytes = await dawAudioEngine.renderSongToWav(song);
      const slug = song.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mixdown";
      triggerDownload(new Blob([wavBytes], { type: "audio/wav" }), `${slug}.wav`);
      studio.flash(`BOUNCED WAV: ${slug.toUpperCase()}.WAV`);
    } catch (err) {
      studio.flash(err instanceof Error ? err.message.toUpperCase() : "WAV BOUNCE FAILED");
    } finally {
      setExportingWav(false);
    }
  }

  function handleExportMidi() {
    const specs = dawSongToMidiSpecs(song);
    if (specs.length === 0) {
      studio.flash("ADD BLOCKS WITH NOTES BEFORE EXPORTING MIDI");
      return;
    }
    const bytes = buildMidiFile(song.bpm, specs);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const slug = song.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gridsound";
    triggerDownload(new Blob([copy], { type: "audio/midi" }), `${slug}.mid`);
    studio.flash(`EXPORTED ${specs.length}-TRACK MIDI (${slug.toUpperCase()}.MID)`);
  }

  function handleSendToWalzer() {
    dawAudioEngine.stop();
    setIsPlaying(false);
    const walzerCode = dawSongToWalzer(song);
    onSendToWalzer(walzerCode, song.bpm);
  }

  return (
    <main
      aria-label="GridSound DAW Workspace"
      data-testid="daw-screen"
      data-playing={isPlaying ? "true" : "false"}
      data-mode={playbackMode}
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {/* GridSound DAW Command Bar — crisp single row on desktop, clean wrap on mobile */}
      <header class="flex flex-wrap items-center justify-between gap-1.5 border-b border-outline bg-surface px-2.5 py-2 xl:flex-nowrap">
        {/* Left: Transport + Mode + Position + History */}
        <div class="flex flex-wrap items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={handlePlayToggle}
            aria-label={
              isPlaying
                ? "Stop GridSound DAW playback"
                : playbackMode === "pattern"
                  ? "Play active pattern"
                  : "Play full song arrangement"
            }
            aria-pressed={isPlaying}
            class={`h-8 rounded-sm border px-2 font-label text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
              isPlaying
                ? "border-primary bg-primary text-[#0A0B10]"
                : "border-primary/70 bg-surface-raised text-primary hover:bg-primary hover:text-[#0A0B10]"
            }`}
          >
            {isPlaying ? "Stop" : playbackMode === "pattern" ? "Play Pat" : "Play Song"}
          </button>
          <button
            type="button"
            onClick={handleStop}
            aria-label="Reset playhead to start"
            class="h-8 rounded-sm border border-outline bg-surface-raised px-2 font-label text-xs text-on-surface-dim hover:border-on-surface hover:text-on-surface whitespace-nowrap shrink-0"
          >
            Reset
          </button>

          <div
            role="group"
            aria-label="Playback mode"
            class="flex items-center rounded-sm border border-outline bg-background p-0.5 shrink-0"
          >
            <button
              type="button"
              aria-pressed={playbackMode === "song"}
              onClick={() => setPlaybackMode("song")}
              class={`rounded-sm px-1.5 py-0.5 font-label text-xs font-semibold uppercase whitespace-nowrap shrink-0 ${
                playbackMode === "song"
                  ? "bg-primary text-[#0A0B10]"
                  : "text-on-surface-dim hover:text-on-surface"
              }`}
            >
              Song
            </button>
            <button
              type="button"
              aria-pressed={playbackMode === "pattern"}
              onClick={() => setPlaybackMode("pattern")}
              class={`rounded-sm px-1.5 py-0.5 font-label text-xs font-semibold uppercase whitespace-nowrap shrink-0 ${
                playbackMode === "pattern"
                  ? "bg-primary text-[#0A0B10]"
                  : "text-on-surface-dim hover:text-on-surface"
              }`}
            >
              Pat
            </button>
          </div>

          <div
            aria-label="DAW playhead position"
            class="flex h-8 items-center rounded-sm border border-outline bg-background px-1.5 font-mono text-xs tabular-nums text-primary shrink-0"
          >
            {formatBeatCounter(playheadBeat, song.beatsPerMeasure)}
          </div>

          <button
            type="button"
            disabled={history.past.length === 0}
            aria-label="Undo last DAW edit"
            onClick={() => setHistory((h) => undoHistory(h))}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={history.future.length === 0}
            aria-label="Redo last DAW edit"
            onClick={() => setHistory((h) => redoHistory(h))}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
          >
            Redo
          </button>
        </div>

        {/* Center: Workspace View Tabs */}
        <div
          role="tablist"
          aria-label="GridSound DAW panels"
          class="flex flex-wrap items-center gap-0.5 rounded-sm border border-outline bg-background p-0.5 min-w-0"
        >
          {(
            [
              { id: "showcase", label: "Demo" },
              { id: "arrange", label: "Arrange" },
              { id: "pianoroll", label: "Piano Roll" },
              { id: "synth", label: "Synth" },
              { id: "mixer", label: "Mixer & FX" },
            ] as const
          ).map((t) => {
            const active = view === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleViewChange(t.id)}
                class={`rounded-sm px-2 py-1 font-label text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-primary text-[#0A0B10]"
                    : "text-on-surface-dim hover:text-on-surface"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Right: Templates, .gs File I/O, Exports & BEAST Walzer Bridge */}
        <div class="flex flex-wrap items-center gap-1 min-w-0">
          <select
            aria-label="Load GridSound song template"
            value={templateId}
            onChange={(e) => handleTemplateChange((e.target as HTMLSelectElement).value)}
            class="h-8 max-w-[126px] rounded-sm border border-outline bg-surface-raised px-1.5 font-mono text-xs text-on-surface"
          >
            {DAW_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".gs,.json,application/json"
            aria-label="Import GridSound .gs project file"
            class="hidden"
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              handleImportGsFile(input.files?.[0]);
              input.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap shrink-0"
          >
            Open .gs
          </button>
          <button
            type="button"
            onClick={handleExportGs}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap shrink-0"
          >
            Save .gs
          </button>
          <button
            type="button"
            disabled={exportingWav}
            onClick={() => void handleExportWav()}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {exportingWav ? "..." : "WAV"}
          </button>
          <button
            type="button"
            onClick={handleExportMidi}
            class="h-8 rounded-sm border border-outline bg-surface-raised px-1.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap shrink-0"
          >
            MIDI
          </button>
          <button
            type="button"
            onClick={handleSendToWalzer}
            class="h-8 rounded-sm border border-primary/80 bg-surface-raised px-2 font-label text-xs font-semibold text-primary hover:bg-primary hover:text-[#0A0B10] whitespace-nowrap shrink-0"
          >
            Send to Walzer
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div class="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {view !== "showcase" ? (
          <PatternSidebar
            song={song}
            selectedPatternId={activePattern?.id ?? ""}
            selectedSynthId={activeSynth?.id ?? ""}
            playingPatternId={isPlaying && playbackMode === "pattern" ? (activePattern?.id ?? null) : null}
            onSelectPattern={(patternId) => {
              setSelectedPatternId(patternId);
              const pat = song.patterns[patternId];
              if (pat && pat.type === "synth" && song.synths[pat.synthId]) {
                setSelectedSynthId(pat.synthId);
              }
            }}
            onPlayPattern={(patternId) => handleTogglePatternPlay(patternId)}
            onSelectSynth={(synthId) => {
              setSelectedSynthId(synthId);
              const syn = song.synths[synthId];
              if (syn && song.channels[syn.dest]) setSelectedChannelId(syn.dest);
              if (view === "arrange") setView("synth");
            }}
            onAddPattern={(type) => {
              const res = addPattern(song, { type, synthId: activeSynth?.id });
              setHistory((h) => pushHistory(h, res.song));
              setSelectedPatternId(res.patternId);
              setPlaybackMode("pattern");
              if (view !== "arrange" && view !== "pianoroll") {
                setView("pianoroll");
              }
            }}
            onClonePattern={(patternId) => {
              const res = clonePattern(song, patternId);
              if (!res.patternId) return;
              setHistory((h) => pushHistory(h, res.song));
              setSelectedPatternId(res.patternId);
            }}
            onDeletePattern={(patternId) => {
              commit((s) => deletePattern(s, patternId));
              const remaining = Object.keys(song.patterns).filter((id) => id !== patternId);
              if (selectedPatternId === patternId && remaining[0]) {
                setSelectedPatternId(remaining[0]);
              }
            }}
            onAddSynth={() => {
              const res = addSynth(song);
              setHistory((h) => pushHistory(h, res.song));
              setSelectedSynthId(res.synthId);
              setView("synth");
            }}
          />
        ) : null}

        {/* Right Primary Viewport */}
        <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {view === "showcase" ? (
            <DemoShowcasePanel
              song={song}
              templateId={templateId}
              isPlaying={isPlaying && playbackMode === "song"}
              playheadBeat={playheadBeat}
              exportingWav={exportingWav}
              onPlayToggle={handlePlayShowcaseToggle}
              onJumpToSection={handleJumpToSection}
              onSelectTemplate={(id) => handleTemplateChange(id, true)}
              onToggleTrackMute={(trackId) => commit((s) => toggleTrackMute(s, trackId))}
              onOpenArrange={(startBeat) => {
                if (typeof startBeat === "number") {
                  setPlayheadBeat(startBeat);
                  dawAudioEngine.setBeat(startBeat);
                }
                handleViewChange("arrange");
              }}
              onOpenPianoRoll={(patternId, paramMode) => {
                if (patternId && song.patterns[patternId]) {
                  setSelectedPatternId(patternId);
                  const pat = song.patterns[patternId];
                  if (pat.type === "synth" && song.synths[pat.synthId]) {
                    setSelectedSynthId(pat.synthId);
                  }
                }
                setRequestedParamMode(paramMode);
                handleViewChange("pianoroll");
              }}
              onOpenSynth={(synthId, auditionMidi) => {
                const targetId = synthId && song.synths[synthId] ? synthId : activeSynth?.id;
                if (targetId) {
                  setSelectedSynthId(targetId);
                  const syn = song.synths[targetId];
                  if (syn && typeof auditionMidi === "number") {
                    dawAudioEngine.audition(song, {
                      type: "synth",
                      synthId: syn.id,
                      dest: syn.dest,
                      midi: auditionMidi,
                    });
                  }
                }
                handleViewChange("synth");
              }}
              onOpenMixer={(channelId) => {
                if (channelId && song.channels[channelId]) {
                  setSelectedChannelId(channelId);
                }
                handleViewChange("mixer");
              }}
              onExportWav={() => void handleExportWav()}
              onExportMidi={handleExportMidi}
              onSendToWalzer={handleSendToWalzer}
              onAuditionStem={(opts) => dawAudioEngine.audition(song, opts)}
            />
          ) : null}

          {view === "arrange" ? (
            <div class="grid min-h-0 flex-1 grid-rows-[minmax(220px,0.95fr)_minmax(240px,1.05fr)] overflow-hidden">
              <div class="flex min-h-0 overflow-hidden border-b border-outline">
                <ArrangementTimeline
                  song={song}
                  selectedPatternId={activePattern?.id ?? ""}
                  selectedBlockId={selectedBlockId}
                  playheadBeat={playbackMode === "song" ? playheadBeat : 0}
                  isPlaying={isPlaying && playbackMode === "song"}
                  onSelectBlock={(blockId, patternId) => {
                    setSelectedBlockId(blockId);
                    if (patternId) setSelectedPatternId(patternId);
                  }}
                  onAddBlock={(trackId, beat) => {
                    if (!activePattern) return;
                    const res = addBlock(song, activePattern.id, trackId, beat);
                    if (!res.blockId) return;
                    setHistory((h) => pushHistory(h, res.song));
                    setSelectedBlockId(res.blockId);
                  }}
                  onMoveBlock={(blockId, trackId, when) =>
                    commit((s) => moveBlock(s, blockId, trackId, when))
                  }
                  onResizeBlock={(blockId, duration) =>
                    commit((s) => resizeBlock(s, blockId, duration))
                  }
                  onDuplicateBlock={(blockId) => {
                    const res = duplicateBlock(song, blockId);
                    if (!res.blockId) return;
                    setHistory((h) => pushHistory(h, res.song));
                    setSelectedBlockId(res.blockId);
                  }}
                  onDeleteBlock={(blockId) => {
                    commit((s) => deleteBlock(s, blockId));
                    if (selectedBlockId === blockId) setSelectedBlockId(null);
                  }}
                  onToggleTrackMute={(trackId) => commit((s) => toggleTrackMute(s, trackId))}
                  onAddTrack={() => commit((s) => addTrack(s).song)}
                  onSeekBeat={(beat) => {
                    dawAudioEngine.setBeat(beat);
                    setPlayheadBeat(beat);
                  }}
                  onSetSongDuration={(beats) => commit((s) => setSongDuration(s, beats))}
                />
              </div>

              {activePattern ? (
                <div class="flex min-h-0 overflow-hidden">
                  <PianoRollEditor
                    song={song}
                    pattern={activePattern}
                    playheadBeat={playbackMode === "pattern" ? playheadBeat : 0}
                    isPatternPlaying={isPlaying && playbackMode === "pattern"}
                    onUpsertKey={(k) =>
                      commit((s) => upsertKey(s, activePattern.id, k).song)
                    }
                    onUpdateKey={(keyId, patch) =>
                      commitLive((s) => updateKey(s, activePattern.id, keyId, patch))
                    }
                    onDeleteKey={(keyId) =>
                      commit((s) => deleteKey(s, activePattern.id, keyId))
                    }
                    onClearKeys={() => commit((s) => clearPatternKeys(s, activePattern.id))}
                    onUpdatePatternMeta={(patch) =>
                      commitLive((s) => updatePatternMeta(s, activePattern.id, patch))
                    }
                    onAuditionMidi={(midi) =>
                      dawAudioEngine.audition(song, {
                        type: activePattern.type,
                        synthId: activePattern.synthId,
                        dest: activePattern.dest,
                        midi,
                      })
                    }
                    onTogglePlayPattern={() => handleTogglePatternPlay(activePattern.id)}
                    onSeekPatternBeat={(beat) => {
                      setPlaybackMode("pattern");
                      dawAudioEngine.setBeat(beat);
                      setPlayheadBeat(beat);
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {view === "pianoroll" && activePattern ? (
            <PianoRollEditor
              song={song}
              pattern={activePattern}
              playheadBeat={playbackMode === "pattern" ? playheadBeat : 0}
              isPatternPlaying={isPlaying && playbackMode === "pattern"}
              onUpsertKey={(k) => commit((s) => upsertKey(s, activePattern.id, k).song)}
              onUpdateKey={(keyId, patch) =>
                commitLive((s) => updateKey(s, activePattern.id, keyId, patch))
              }
              onDeleteKey={(keyId) => commit((s) => deleteKey(s, activePattern.id, keyId))}
              onClearKeys={() => commit((s) => clearPatternKeys(s, activePattern.id))}
              onUpdatePatternMeta={(patch) =>
                commitLive((s) => updatePatternMeta(s, activePattern.id, patch))
              }
              onAuditionMidi={(midi) =>
                dawAudioEngine.audition(song, {
                  type: activePattern.type,
                  synthId: activePattern.synthId,
                  dest: activePattern.dest,
                  midi,
                })
              }
              onTogglePlayPattern={() => handleTogglePatternPlay(activePattern.id)}
              onSeekPatternBeat={(beat) => {
                setPlaybackMode("pattern");
                dawAudioEngine.setBeat(beat);
                setPlayheadBeat(beat);
              }}
              requestedParamMode={requestedParamMode}
            />
          ) : null}

          {view === "synth" && activeSynth ? (
            <SynthPanel
              song={song}
              synth={activeSynth}
              onUpdateMeta={(patch) => commitLive((s) => updateSynthMeta(s, activeSynth.id, patch))}
              onAddOscillator={() => commit((s) => addOscillator(s, activeSynth.id))}
              onUpdateOscillator={(oscId, patch) =>
                commitLive((s) => updateOscillator(s, activeSynth.id, oscId, patch))
              }
              onRemoveOscillator={(oscId) =>
                commit((s) => removeOscillator(s, activeSynth.id, oscId))
              }
              onUpdateEnv={(patch) => commitLive((s) => updateSynthEnv(s, activeSynth.id, patch))}
              onUpdateFilter={(patch) =>
                commitLive((s) => updateSynthFilter(s, activeSynth.id, patch))
              }
              onUpdateLfo={(patch) => commitLive((s) => updateSynthLfo(s, activeSynth.id, patch))}
              onAuditionMidi={(midi) =>
                dawAudioEngine.audition(song, {
                  type: "synth",
                  synthId: activeSynth.id,
                  dest: activeSynth.dest,
                  midi,
                })
              }
            />
          ) : null}

          {view === "mixer" ? (
            <DawMixerPanel
              song={song}
              isPlaying={isPlaying}
              selectedChannelId={selectedChannelId}
              onSelectChannel={setSelectedChannelId}
              onAddChannel={() => {
                const res = addChannel(song);
                setHistory((h) => pushHistory(h, res.song));
                setSelectedChannelId(res.channelId);
              }}
              onUpdateChannel={(channelId, patch) =>
                commitLive((s) => updateChannel(s, channelId, patch))
              }
              onAddEffect={(channelId, type) => commit((s) => addEffect(s, channelId, type).song)}
              onUpdateEffect={(effectId, patch) =>
                commitLive((s) => updateEffect(s, effectId, patch))
              }
              onRemoveEffect={(effectId) => commit((s) => removeEffect(s, effectId))}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}
