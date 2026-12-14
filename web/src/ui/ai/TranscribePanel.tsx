import { useEffect, useRef, useState } from "preact/hooks";
import type { AiController } from "../../ai/controller";
import {
  buildMidiFile,
  cleanMusicalTrack,
  midiToStrudelNote,
  midiTracksToPadCodes,
  midiTracksToWalzer,
  rootNameToPc,
  type MidiTrackSpec,
} from "../../audio/midiExport";
import {
  analyzeStemsLocally,
  createClubDemoAudio,
  decodeAudioDataBuffer,
  encodeMonoWavBase64,
  fetchAudioFromUrl,
  playAudioBuffer,
  separateAudioIntoStems,
  stopStemPlayback,
  type ExtractedStem,
} from "../../audio/stemMidi";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { getSample } from "../../launchpad/library";
import { liveSynth } from "../../synth/liveSynth";
import type { Studio } from "../studio/useStudio";

type TargetGenre = "auto" | "techno" | "psytrance" | "psycho" | "acid";

interface ExtractionOutput {
  sourceName: string;
  modeUsed: "gemini" | "dsp";
  genre: string;
  bpm: number;
  rootName: string;
  scale: string;
  moodSummary: string;
  tracks: MidiTrackSpec[];
  walzerCode: string;
  padCodes: { drums: string; bass: string; synth: string; ai: string };
}

const ROLE_COLORS: Record<MidiTrackSpec["role"], string> = {
  drums: "#b6ff3b",
  bass: "#22d3ee",
  lead: "#d946ef",
  arp: "#fbbf24",
};

interface TranscribePanelProps {
  controller: AiController;
  studio: Studio;
  onOpenInWalzer?: (code: string, bpm: number) => void;
}

export function TranscribePanel({
  studio,
  onOpenInWalzer,
}: TranscribePanelProps) {
  const [url, setUrl] = useState("");
  const [targetGenre, setTargetGenre] = useState<TargetGenre>("auto");
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [sourceBuffer, setSourceBuffer] = useState<AudioBuffer | null>(null);
  const [stems, setStems] = useState<ExtractedStem[]>([]);
  const [playingStemId, setPlayingStemId] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractionOutput | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [midiPlaying, setMidiPlaying] = useState(false);
  const [midiStep, setMidiStep] = useState(-1);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;

  useEffect(() => {
    return () => {
      stopStemPlayback();
    };
  }, []);

  // MIDI Preview Sequencer (plays extracted 32-step musical MIDI via modern club drums + liveSynth!)
  useEffect(() => {
    if (!midiPlaying || !resultRef.current) {
      setMidiStep(-1);
      return;
    }
    const r = resultRef.current;
    const eng = getLaunchpadEngine();
    void eng.init().then(() => eng.resume());

    const stepMs = Math.max(55, Math.round((60000 / Math.max(60, r.bpm)) / 4));
    let cur = 0;

    const tick = () => {
      const s = cur % 32;
      setMidiStep(s);
      for (const track of r.tracks) {
        const hits = track.notes.filter((n) => n.step === s);
        for (const hit of hits) {
          if (track.role === "drums") {
            const sampleId =
              hit.midi <= 37
                ? "kickPunch"
                : hit.midi <= 40
                  ? "snareClap"
                  : hit.midi <= 44
                    ? "hatCls"
                    : "hatOpen";
            const def = getSample(sampleId);
            if (def && eng.isReady()) {
              eng.preview(def, (hit.velocity / 127) * 0.9);
            }
          } else {
            liveSynth.noteOn(
              hit.midi,
              (hit.velocity / 127) * 0.78,
              (stepMs / 1000) * Math.max(0.65, hit.durationSteps * 0.85),
            );
          }
        }
      }
      cur++;
    };

    tick();
    const id = window.setInterval(tick, stepMs);
    return () => window.clearInterval(id);
  }, [midiPlaying]);

  async function ingestDecodedAudio(name: string, buf: AudioBuffer, runGeminiAfter = false) {
    setError(null);
    setMidiPlaying(false);
    stopStemPlayback();
    setPlayingStemId(null);
    setSourceName(name);
    setSourceBuffer(buf);

    setBusyStep("Separating 4 playable audio stem layers...");
    const isolated = await separateAudioIntoStems(buf);
    setStems(isolated);

    const local = analyzeStemsLocally(isolated, targetGenre);
    if (!runGeminiAfter) {
      setResult({
        sourceName: name,
        modeUsed: "dsp",
        genre: local.genre,
        bpm: local.bpm,
        rootName: local.rootName,
        scale: local.scale,
        moodSummary: local.moodSummary,
        tracks: local.tracks,
        walzerCode: local.walzerCode,
        padCodes: local.padCodes,
      });
      setBusyStep(null);
      studio.flash(`EXTRACTED 4 STEMS & MUSICAL MIDI (${local.bpm} BPM ${local.rootName})`);
      return;
    }

    await runGeminiListen(name, buf, isolated);
  }

  async function runGeminiListen(name: string, buf: AudioBuffer, isolated: ExtractedStem[]) {
    setError(null);
    setBusyStep("Encoding audio & listening with Gemini...");
    const local = analyzeStemsLocally(isolated, targetGenre);

    try {
      const { audioBase64, mimeType } = encodeMonoWavBase64(buf, 10, 16000);
      const res = await fetch("/api/ai/analyze-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          targetGenre,
          dspSummary: local.summaryForGemini,
        }),
      });
      if (!res.ok) {
        let msg = `Gemini audio analysis failed (HTTP ${res.status})`;
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const data = (await res.json()) as {
        genre?: string;
        bpm?: number;
        root?: string;
        scale?: string;
        moodSummary?: string;
        walzerCode?: string;
        padCodes?: { drums: string; bass: string; synth: string; ai: string };
        tracks?: MidiTrackSpec[];
      };

      const bpm = Math.max(80, Math.min(180, Math.round(data.bpm ?? local.bpm)));
      const rootName = data.root ?? local.rootName;
      const rootPc = rootNameToPc(rootName);
      const scale = data.scale ?? local.scale;
      const genre = data.genre ?? local.genre;

      const rawTracks = Array.isArray(data.tracks) && data.tracks.length > 0 ? data.tracks : local.tracks;
      const cleanedTracks = rawTracks.map((t) => cleanMusicalTrack(t, rootPc, scale, 32));
      const walzerCode =
        data.walzerCode && data.walzerCode.trim().length > 20
          ? data.walzerCode
          : midiTracksToWalzer(bpm, `${genre.toUpperCase()} ${name}`, cleanedTracks);
      const padCodes = data.padCodes?.drums ? data.padCodes : midiTracksToPadCodes(cleanedTracks);

      setResult({
        sourceName: name,
        modeUsed: "gemini",
        genre,
        bpm,
        rootName,
        scale,
        moodSummary: data.moodSummary || local.moodSummary,
        tracks: cleanedTracks,
        walzerCode,
        padCodes,
      });
      studio.flash(`GEMINI EXTRACTED ${cleanedTracks.length} MUSICAL MIDI TRACKS (${bpm} BPM)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gemini analysis failed";
      setError(`${msg} — You can still use "LOCAL DSP MIDI" below without an API key.`);
    } finally {
      setBusyStep(null);
    }
  }

  async function handleUrlImport(useGemini: boolean) {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Paste a direct audio URL (.mp3, .wav, .ogg, .m4a) first.");
      return;
    }
    setError(null);
    setBusyStep("Downloading audio safely via server...");
    try {
      const { arrayBuffer } = await fetchAudioFromUrl(trimmed);
      setBusyStep("Decoding audio file...");
      const decoded = await decodeAudioDataBuffer(arrayBuffer);
      const label = trimmed.split("/").pop()?.split("?")[0] || "URL Track";
      await ingestDecodedAudio(label, decoded, useGemini);
    } catch (err) {
      setBusyStep(null);
      setError(err instanceof Error ? err.message : "Failed to load audio from URL.");
    }
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusyStep(`Decoding ${file.name}...`);
    try {
      const buf = await file.arrayBuffer();
      const decoded = await decodeAudioDataBuffer(buf);
      await ingestDecodedAudio(file.name, decoded, false);
    } catch (err) {
      setBusyStep(null);
      setError(err instanceof Error ? err.message : "Could not decode this audio file.");
    }
  }

  async function handleDemoLoad(style: "techno" | "psytrance" | "psycho") {
    setError(null);
    setBusyStep(`Rendering ${style.toUpperCase()} club reference audio...`);
    try {
      const buf = await createClubDemoAudio(style);
      const label =
        style === "psycho"
          ? "Dark Forest 150 Demo"
          : style === "psytrance"
            ? "Full-On Psy 144 Demo"
            : "Berlin Techno 138 Demo";
      await ingestDecodedAudio(label, buf, false);
    } catch (err) {
      setBusyStep(null);
      setError(err instanceof Error ? err.message : "Demo synthesis failed.");
    }
  }

  function downloadMidiFile() {
    if (!result) return;
    const bytes = buildMidiFile(result.bpm, result.tracks);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/midi" });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = dlUrl;
    const slug = result.sourceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28);
    a.download = `beast-${slug || "club"}-${result.bpm}bpm.mid`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
    studio.flash("DOWNLOADED MULTI-TRACK .MID FILE");
  }

  function applyToStagePads() {
    if (!result) return;
    const targets: { group: "drums" | "bass" | "synth" | "ai"; code: string }[] = [
      { group: "drums", code: result.padCodes.drums },
      { group: "bass", code: result.padCodes.bass },
      { group: "synth", code: result.padCodes.synth },
      { group: "ai", code: result.padCodes.ai },
    ];
    let applied = 0;
    for (const t of targets) {
      const pad = studio.project.pads.find((p) => p.group === t.group && !p.locked);
      if (pad) {
        studio.updatePad(pad.id, {
          code: t.code,
          label: `${result.genre.slice(0, 5)} ${t.group.slice(0, 4)}`.toUpperCase(),
        });
        applied++;
      }
    }
    studio.setBpm(result.bpm);
    studio.flash(`APPLIED ${applied} MUSICAL LAYERS TO STAGE PADS @ ${result.bpm} BPM`);
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {/* Step 1: Audio Source Bar (Direct Link, File Upload, Instant Demo Tracks) */}
      <section class="rounded-sm border border-outline bg-surface p-3.5">
        <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-label text-xs font-bold uppercase tracking-wider text-primary">
              AUDIO-TO-LAYERS &amp; MUSICAL MIDI EXTRACTOR
            </h2>
            <p class="text-xs text-on-surface-dim">
              Drop a track or paste a direct audio link to isolate 4 playable stems and generate scale-locked Techno / Psytrance MIDI.
            </p>
          </div>

          <label class="flex items-center gap-2">
            <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
              TARGET GENRE
            </span>
            <select
              aria-label="Target electronic genre"
              value={targetGenre}
              onChange={(e) => setTargetGenre((e.target as HTMLSelectElement).value as TargetGenre)}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-xs text-on-surface"
            >
              <option value="auto">Auto Detect</option>
              <option value="techno">Peak-Time Techno</option>
              <option value="psytrance">Full-On Psytrance</option>
              <option value="psycho">Dark Psy / Psycho</option>
              <option value="acid">Acid 303 Rave</option>
            </select>
          </label>
        </div>

        {/* Direct Audio URL Row */}
        <div class="flex flex-wrap gap-2">
          <input
            type="url"
            value={url}
            onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
            placeholder="https://example.com/track.mp3 or .wav (direct audio link)"
            aria-label="Direct audio URL"
            class="h-10 min-w-[240px] flex-1 rounded-sm border border-outline bg-background px-3 font-mono text-xs text-on-surface placeholder:text-on-surface-dim/70 focus:border-primary focus:outline-none"
          />
          <button
            type="button"
            disabled={busyStep !== null}
            onClick={() => void handleUrlImport(true)}
            class="h-10 rounded-sm bg-primary px-4 font-label text-[11px] font-bold uppercase tracking-wider text-[#0a0b10] hover:brightness-110 disabled:opacity-50"
          >
            FETCH + GEMINI MIDI
          </button>
          <button
            type="button"
            disabled={busyStep !== null}
            onClick={() => void handleUrlImport(false)}
            class="h-10 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary disabled:opacity-50"
          >
            FETCH + LOCAL DSP
          </button>
        </div>

        {/* File Upload + Instant Club Demos */}
        <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-outline/60 pt-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              class="hidden"
              onChange={(e) => void handleFileSelect((e.target as HTMLInputElement).files?.[0])}
            />
            <button
              type="button"
              disabled={busyStep !== null}
              onClick={() => fileInputRef.current?.click()}
              class="h-9 rounded-sm border border-cyan-400/70 bg-cyan-500/15 px-3.5 font-label text-[11px] font-semibold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              UPLOAD AUDIO FILE
            </button>

            <span class="font-label text-[10px] uppercase tracking-wider text-on-surface-dim">
              OR TEST INSTANT DEMO:
            </span>
            <button
              type="button"
              disabled={busyStep !== null}
              onClick={() => void handleDemoLoad("techno")}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              TECHNO 138
            </button>
            <button
              type="button"
              disabled={busyStep !== null}
              onClick={() => void handleDemoLoad("psytrance")}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              PSYTRANCE 144
            </button>
            <button
              type="button"
              disabled={busyStep !== null}
              onClick={() => void handleDemoLoad("psycho")}
              class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
            >
              DARK PSY 150
            </button>
          </div>

          {sourceBuffer && stems.length > 0 ? (
            <div class="flex items-center gap-2">
              <button
                type="button"
                disabled={busyStep !== null}
                onClick={() => void runGeminiListen(sourceName ?? "Audio", sourceBuffer, stems)}
                class="h-8 rounded-sm bg-fuchsia-500 px-3 font-label text-[10px] font-bold uppercase tracking-wider text-white hover:bg-fuchsia-400 disabled:opacity-50"
              >
                GEMINI DEEP LISTEN
              </button>
              <button
                type="button"
                disabled={busyStep !== null}
                onClick={() => {
                  const local = analyzeStemsLocally(stems, targetGenre);
                  setError(null);
                  setResult({
                    sourceName: sourceName ?? "Audio",
                    modeUsed: "dsp",
                    genre: local.genre,
                    bpm: local.bpm,
                    rootName: local.rootName,
                    scale: local.scale,
                    moodSummary: local.moodSummary,
                    tracks: local.tracks,
                    walzerCode: local.walzerCode,
                    padCodes: local.padCodes,
                  });
                }}
                class="h-8 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
              >
                LOCAL DSP MIDI
              </button>
            </div>
          ) : null}
        </div>

        {busyStep ? (
          <div class="mt-2.5 rounded-sm border border-primary/40 bg-primary/10 px-3 py-2 font-mono text-xs text-primary">
            {busyStep}
          </div>
        ) : null}

        {error ? (
          <div class="mt-2.5 rounded-sm border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        ) : null}
      </section>

      {/* Step 2: 4 Isolated Playable Audio Stem Layers */}
      {stems.length > 0 ? (
        <section
          aria-label="Isolated audio stem layers"
          class="rounded-sm border border-outline bg-surface p-3.5"
        >
          <div class="mb-2.5 flex items-center justify-between">
            <h3 class="font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface">
              ISOLATED PLAYABLE STEM LAYERS — {sourceName}
            </h3>
            {playingStemId ? (
              <button
                type="button"
                onClick={() => {
                  stopStemPlayback();
                  setPlayingStemId(null);
                }}
                class="h-7 rounded-sm bg-rose-500 px-3 font-label text-[10px] font-bold uppercase text-white"
              >
                STOP STEM
              </button>
            ) : null}
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {stems.map((stem) => {
              const isPlaying = playingStemId === stem.id;
              return (
                <div
                  key={stem.id}
                  class="flex flex-col gap-2 rounded-sm border border-outline bg-background/80 p-2.5"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <div class="font-label text-xs font-bold text-on-surface">{stem.label}</div>
                      <div class="font-mono text-[10px] text-on-surface-dim">{stem.freqLabel}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (isPlaying) {
                          stopStemPlayback();
                          setPlayingStemId(null);
                        } else {
                          setPlayingStemId(stem.id);
                          playAudioBuffer(stem.buffer, () => setPlayingStemId(null));
                        }
                      }}
                      class={`h-7 rounded-sm px-2.5 font-label text-[10px] font-bold uppercase tracking-wider ${
                        isPlaying
                          ? "bg-rose-500 text-white"
                          : "border border-outline bg-surface-raised text-on-surface hover:border-primary"
                      }`}
                    >
                      {isPlaying ? "STOP" : "SOLO"}
                    </button>
                  </div>

                  {/* Mini Stem Waveform */}
                  <div class="flex h-10 items-end gap-[2px] rounded-sm bg-[#07080d] px-1 py-1">
                    {stem.peaks.map((p, idx) => (
                      <div
                        key={idx}
                        class="flex-1 rounded-t-[1px]"
                        style={{
                          height: `${Math.max(10, Math.round(p * 100))}%`,
                          backgroundColor: stem.color,
                          opacity: isPlaying ? 1 : 0.72,
                        }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Step 3: Clean Musical MIDI Piano-Roll & Export Actions */}
      {result ? (
        <section
          aria-label="Extracted musical MIDI tracks"
          class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-3.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline pb-2.5">
            <div>
              <div class="flex items-center gap-2">
                <h3 class="font-label text-xs font-bold uppercase tracking-wider text-primary">
                  QUANTIZED MUSICAL MIDI ({result.modeUsed === "gemini" ? "GEMINI LISTEN" : "LOCAL DSP"})
                </h3>
                <span class="font-mono text-xs text-cyan-300">
                  {result.bpm} BPM · {result.rootName} {result.scale.replace("_", " ")} · {result.genre.toUpperCase()}
                </span>
              </div>
              <p class="mt-0.5 text-xs text-on-surface-dim">{result.moodSummary}</p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMidiPlaying((v) => !v)}
                class={`h-9 rounded-sm px-3.5 font-label text-[11px] font-bold uppercase tracking-wider ${
                  midiPlaying
                    ? "bg-rose-500 text-white"
                    : "bg-primary text-[#0a0b10] hover:brightness-110"
                }`}
              >
                {midiPlaying ? "STOP MIDI" : "PLAY MIDI"}
              </button>

              <button
                type="button"
                onClick={downloadMidiFile}
                class="h-9 rounded-sm border border-cyan-400/70 bg-cyan-500/15 px-3.5 font-label text-[11px] font-bold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25"
              >
                DOWNLOAD .MID
              </button>

              {onOpenInWalzer ? (
                <button
                  type="button"
                  onClick={() => {
                    setMidiPlaying(false);
                    onOpenInWalzer(result.walzerCode, result.bpm);
                  }}
                  class="h-9 rounded-sm border border-fuchsia-400/70 bg-fuchsia-500/15 px-3.5 font-label text-[11px] font-bold uppercase tracking-wider text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  OPEN IN WALZER 3D →
                </button>
              ) : null}

              <button
                type="button"
                onClick={applyToStagePads}
                class="h-9 rounded-sm border border-outline bg-surface-raised px-3.5 font-label text-[11px] font-semibold uppercase tracking-wider text-on-surface hover:border-primary"
              >
                APPLY TO STAGE PADS
              </button>
            </div>
          </div>

          {/* 32-Step Multi-Track Musical MIDI Grid */}
          <div class="flex flex-col gap-2 overflow-x-auto">
            {result.tracks.map((track) => {
              const color = ROLE_COLORS[track.role] ?? "#b6ff3b";
              const stepNotes = new Map<number, number[]>();
              for (const n of track.notes) {
                const arr = stepNotes.get(n.step) ?? [];
                arr.push(n.midi);
                stepNotes.set(n.step, arr);
              }
              return (
                <div
                  key={track.name}
                  class="grid min-w-[640px] grid-cols-[136px_1fr] items-center gap-2"
                >
                  <div class="flex items-center gap-1.5">
                    <span class="h-5 w-1 rounded-full" style={{ backgroundColor: color }} />
                    <div>
                      <div class="font-label text-[11px] font-bold uppercase text-on-surface">
                        {track.name}
                      </div>
                      <div class="font-mono text-[9px] text-on-surface-dim">
                        {track.notes.length} notes · ch {track.channel + 1}
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-32 gap-[2px]">
                    {Array.from({ length: 32 }, (_, s) => {
                      const hits = stepNotes.get(s);
                      const isHead = s === midiStep;
                      const label =
                        hits && hits.length > 0
                          ? track.role === "drums"
                            ? hits[0]! <= 37
                              ? "K"
                              : hits[0]! <= 40
                                ? "C"
                                : "H"
                            : midiToStrudelNote(hits[0]!).replace(/\d/, "").toUpperCase()
                          : "";
                      return (
                        <div
                          key={s}
                          title={
                            hits
                              ? `Step ${s + 1}: ${hits.map(midiToStrudelNote).join(", ")}`
                              : `Step ${s + 1}`
                          }
                          class={`flex h-7 items-center justify-center rounded-[2px] border font-mono text-[9px] font-bold ${
                            isHead ? "ring-1 ring-white" : ""
                          } ${
                            hits
                              ? "border-transparent text-[#0a0b10]"
                              : s % 4 === 0
                                ? "border-outline/50 bg-surface-raised/70 text-transparent"
                                : "border-outline/25 bg-background/60 text-transparent"
                          }`}
                          style={hits ? { backgroundColor: color } : undefined}
                        >
                          {label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
