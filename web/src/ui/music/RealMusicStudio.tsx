import { useEffect, useRef, useState } from "preact/hooks";
import { decodeAudioDataBuffer } from "../../audio/stemMidi";
import { getLaunchpadEngine } from "../../launchpad/engine";
import {
  buildLyriaPrompt,
  computeWaveformPeaks,
  formatTimeSec,
  REAL_MUSIC_PRESETS,
  slugifyFilename,
  validateMusicRequest,
  type LyriaModelId,
  type RealMusicPreset,
  type RealMusicTrackMeta,
} from "../../music/realMusic";
import { realMusicPlayer, type StudioDeckState } from "../../music/studioPlayer";
import {
  deleteStoredRealTrack,
  listStoredRealTracks,
  saveRealTrack,
} from "../../music/trackStore";

export interface RealMusicAudioHandoff {
  title: string;
  arrayBuffer: ArrayBuffer;
  mimeType: string;
}

export interface RealMusicStudioProps {
  onSendAudioToStems?: (handoff: RealMusicAudioHandoff) => void;
  onOpenArrange?: () => void;
  onToast?: (message: string) => void;
}

interface LoadedTrack extends RealMusicTrackMeta {
  localBytes?: ArrayBuffer;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function modelLabel(model: LoadedTrack["model"]): string {
  if (model === "lyria-3-pro-preview") return "Lyria 3 Pro";
  if (model === "lyria-3-clip-preview") return "Lyria 3 Clip";
  return "Local Audio";
}

export function RealMusicStudio({
  onSendAudioToStems,
  onOpenArrange,
  onToast,
}: RealMusicStudioProps) {
  const defaultPreset = REAL_MUSIC_PRESETS[0]!;
  const [selectedPresetId, setSelectedPresetId] = useState<string>(defaultPreset.id);
  const [title, setTitle] = useState<string>(defaultPreset.title);
  const [genre, setGenre] = useState<string>(defaultPreset.genre);
  const [bpm, setBpm] = useState<number>(defaultPreset.bpm);
  const [prompt, setPrompt] = useState<string>(defaultPreset.prompt);
  const [model, setModel] = useState<LyriaModelId>("lyria-3-clip-preview");
  const [instrumental, setInstrumental] = useState<boolean>(defaultPreset.instrumental);
  const [lyricsInput, setLyricsInput] = useState<string>("");

  const [tracks, setTracks] = useState<LoadedTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [deck, setDeck] = useState<StudioDeckState>(() => realMusicPlayer.getState());
  const [generating, setGenerating] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [showLyrics, setShowLyrics] = useState<boolean>(false);
  const [savingToPads, setSavingToPads] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bytesCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null;

  // Subscribe to studio deck audio state
  useEffect(() => {
    return realMusicPlayer.subscribe(setDeck);
  }, []);

  // Generation elapsed counter
  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [generating]);

  // Load persisted real tracks from IndexedDB and server track cache
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const merged = new Map<string, LoadedTrack>();

      const localRows = await listStoredRealTracks();
      for (const row of localRows) {
        bytesCacheRef.current.set(row.meta.id, row.audioBytes);
        merged.set(row.meta.id, { ...row.meta, localBytes: row.audioBytes });
      }

      try {
        const res = await fetch("/api/music/tracks");
        if (res.ok) {
          const data = (await res.json()) as { tracks?: RealMusicTrackMeta[] };
          for (const item of data.tracks ?? []) {
            if (!merged.has(item.id)) {
              merged.set(item.id, item);
            }
          }
        }
      } catch {
        // Server track listing is optional when offline
      }

      if (cancelled) return;
      const list = Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
      setTracks(list);
      if (list[0]) {
        setActiveTrackId(list[0].id);
        const bytes = bytesCacheRef.current.get(list[0].id);
        if (bytes) {
          realMusicPlayer.loadBlob(new Blob([bytes], { type: list[0].mimeType }), false);
        } else {
          realMusicPlayer.loadUrl(list[0].audioUrl, false);
        }
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Draw waveform & live spectrum visualizer on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    let rafId = 0;

    const renderFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, Math.floor(rect.width));
      const height = Math.max(64, Math.floor(rect.height));
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx2d.save();
      ctx2d.scale(dpr, dpr);

      ctx2d.fillStyle = "#0a0b10";
      ctx2d.fillRect(0, 0, width, height);

      // Subtle center baseline
      ctx2d.strokeStyle = "#2a2e3d";
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, height / 2);
      ctx2d.lineTo(width, height / 2);
      ctx2d.stroke();

      const peaks =
        activeTrack?.peaks && activeTrack.peaks.length > 0
          ? activeTrack.peaks
          : Array.from({ length: 96 }, (_, i) => 0.16 + 0.34 * Math.abs(Math.sin(i * 0.24)));
      const progress = deck.duration > 0 ? Math.max(0, Math.min(1, deck.currentTime / deck.duration)) : 0;

      // Live FFT glow bars underneath waveform when playing
      const analyser = deck.playing ? realMusicPlayer.getAnalyser() : null;
      if (analyser) {
        const freq = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freq);
        const bars = 48;
        const barW = width / bars;
        ctx2d.fillStyle = "rgba(34, 228, 255, 0.16)";
        for (let i = 0; i < bars; i++) {
          const val = (freq[i] ?? 0) / 255;
          const h = Math.max(2, val * height * 0.85);
          ctx2d.fillRect(i * barW + 1, height - h, Math.max(1, barW - 2), h);
        }
      }

      // Static/scrubbable waveform bars
      const count = peaks.length;
      const step = width / count;
      const barWidth = Math.max(2, step - 2);
      for (let i = 0; i < count; i++) {
        const amp = peaks[i] ?? 0.15;
        const barH = Math.max(4, amp * (height - 14));
        const x = i * step + 1;
        const y = (height - barH) / 2;
        const barFrac = i / count;
        ctx2d.fillStyle = barFrac <= progress ? "#b6ff3b" : "#3a4056";
        ctx2d.fillRect(x, y, barWidth, barH);
      }

      // Playhead cursor
      if (activeTrack) {
        const px = progress * width;
        ctx2d.fillStyle = "#ffffff";
        ctx2d.fillRect(Math.max(0, Math.min(width - 2, px)), 0, 2, height);
      }

      ctx2d.restore();
      if (deck.playing) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [activeTrack, deck.playing, deck.currentTime, deck.duration]);

  async function ensureTrackBytes(track: LoadedTrack): Promise<ArrayBuffer> {
    const cached = bytesCacheRef.current.get(track.id);
    if (cached) return cached;
    const res = await fetch(track.audioUrl);
    if (!res.ok) throw new Error(`Could not load audio stream (HTTP ${res.status})`);
    const buf = await res.arrayBuffer();
    bytesCacheRef.current.set(track.id, buf);
    return buf;
  }

  async function extractPeaksAndDuration(bytes: ArrayBuffer): Promise<{ peaks: number[]; durationSec: number }> {
    try {
      const decoded = await decodeAudioDataBuffer(bytes);
      const peaks = computeWaveformPeaks(decoded.getChannelData(0), 96);
      return { peaks, durationSec: decoded.duration };
    } catch {
      return { peaks: [], durationSec: 0 };
    }
  }

  async function selectTrack(track: LoadedTrack, autoPlay: boolean) {
    setActiveTrackId(track.id);
    setError(null);
    const cached = bytesCacheRef.current.get(track.id);
    if (cached) {
      realMusicPlayer.loadBlob(new Blob([cached], { type: track.mimeType }), autoPlay);
      return;
    }
    realMusicPlayer.loadUrl(track.audioUrl, autoPlay);
    // Background fetch to cache bytes + waveform peaks in IndexedDB
    try {
      const bytes = await ensureTrackBytes(track);
      const { peaks, durationSec } = await extractPeaksAndDuration(bytes);
      const enriched: LoadedTrack = {
        ...track,
        peaks: peaks.length > 0 ? peaks : track.peaks,
        durationSec: durationSec || track.durationSec,
        localBytes: bytes,
      };
      await saveRealTrack(enriched, bytes);
      setTracks((prev) => prev.map((t) => (t.id === track.id ? enriched : t)));
    } catch {
      // keep streaming from URL
    }
  }

  function applyPreset(preset: RealMusicPreset) {
    setSelectedPresetId(preset.id);
    setTitle(preset.title);
    setGenre(preset.genre);
    setBpm(preset.bpm);
    setPrompt(preset.prompt);
    setInstrumental(preset.instrumental);
    setError(null);
  }

  async function generateTrack(override?: Partial<{
    title: string;
    genre: string;
    bpm: number;
    prompt: string;
    instrumental: boolean;
    model: LyriaModelId;
  }>) {
    const reqTitle = override?.title ?? title;
    const reqGenre = override?.genre ?? genre;
    const reqBpm = override?.bpm ?? bpm;
    const reqPrompt = override?.prompt ?? prompt;
    const reqInstrumental = override?.instrumental ?? instrumental;
    const reqModel = override?.model ?? model;

    const validation = validateMusicRequest({
      prompt: reqPrompt,
      title: reqTitle,
      genre: reqGenre,
      bpm: reqBpm,
      model: reqModel,
      instrumental: reqInstrumental,
      lyrics: lyricsInput,
    });
    if (!validation.ok) {
      setError(validation.error ?? "Invalid music generation request.");
      return;
    }

    const composedPrompt = buildLyriaPrompt({
      prompt: reqPrompt,
      title: reqTitle,
      genre: reqGenre,
      bpm: reqBpm,
      model: reqModel,
      instrumental: reqInstrumental,
      lyrics: lyricsInput,
    });

    setGenerating(true);
    setError(null);

    try {
      const res = await fetch("/api/music/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: reqPrompt.trim(),
          composedPrompt,
          title: reqTitle.trim() || reqPrompt.trim().slice(0, 56),
          genre: reqGenre.trim() || "Studio Music",
          bpm: reqBpm,
          model: reqModel,
          instrumental: reqInstrumental,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        track?: RealMusicTrackMeta;
        error?: string;
      };

      if (!res.ok || !data.track) {
        throw new Error(data.error || `Music generation failed (HTTP ${res.status})`);
      }

      const generated = data.track;
      let localBytes: ArrayBuffer | undefined;
      let peaks: number[] = [];
      let durationSec: number | null = generated.durationSec;

      try {
        localBytes = await ensureTrackBytes(generated);
        const decodedInfo = await extractPeaksAndDuration(localBytes);
        peaks = decodedInfo.peaks;
        if (decodedInfo.durationSec > 0) durationSec = decodedInfo.durationSec;
      } catch {
        // Still playable directly from generated.audioUrl
      }

      const fullTrack: LoadedTrack = {
        ...generated,
        peaks,
        durationSec,
        localBytes,
      };

      if (localBytes) {
        await saveRealTrack(fullTrack, localBytes);
      }

      setTracks((prev) => [fullTrack, ...prev.filter((t) => t.id !== fullTrack.id)]);
      setActiveTrackId(fullTrack.id);
      if (localBytes) {
        realMusicPlayer.loadBlob(new Blob([localBytes], { type: fullTrack.mimeType }), true);
      } else {
        realMusicPlayer.loadUrl(fullTrack.audioUrl, true);
      }
      onToast?.(`MASTERED REAL TRACK: ${fullTrack.title.toUpperCase()}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate music track.";
      setError(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleUploadAudio(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const bytes = await file.arrayBuffer();
      const { peaks, durationSec } = await extractPeaksAndDuration(bytes);
      const id = `upload_${Date.now().toString(36)}`;
      const cleanName = file.name.replace(/\.[^.]+$/, "") || "Uploaded Track";
      const meta: LoadedTrack = {
        id,
        title: cleanName,
        prompt: `Imported local audio file (${file.name})`,
        genre: "Uploaded Audio",
        bpm: null,
        model: "upload",
        instrumental: false,
        mimeType: file.type || "audio/mpeg",
        sizeBytes: bytes.byteLength,
        durationSec: durationSec || null,
        lyrics: "",
        audioUrl: "",
        createdAt: Date.now(),
        peaks,
        localBytes: bytes,
      };
      bytesCacheRef.current.set(id, bytes);
      await saveRealTrack(meta, bytes);
      setTracks((prev) => [meta, ...prev]);
      setActiveTrackId(id);
      realMusicPlayer.loadBlob(new Blob([bytes], { type: meta.mimeType }), true);
      onToast?.(`LOADED AUDIO FILE: ${cleanName.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not decode this audio file.");
    }
  }

  async function handleDownloadTrack(track: LoadedTrack) {
    try {
      const bytes = await ensureTrackBytes(track);
      const blob = new Blob([bytes], { type: track.mimeType || "audio/mpeg" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = slugifyFilename(track.title, track.mimeType || "audio/mpeg");
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      onToast?.(`DOWNLOADED ${a.download.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download track.");
    }
  }

  async function handleSendToStems(track: LoadedTrack) {
    if (!onSendAudioToStems) return;
    try {
      const bytes = await ensureTrackBytes(track);
      realMusicPlayer.pause();
      onSendAudioToStems({
        title: track.title,
        arrayBuffer: bytes.slice(0),
        mimeType: track.mimeType || "audio/mpeg",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load track audio for stem separation.");
    }
  }

  async function handleSaveToLaunchpad(track: LoadedTrack) {
    if (savingToPads) return;
    setSavingToPads(true);
    try {
      const bytes = await ensureTrackBytes(track);
      const eng = getLaunchpadEngine();
      await eng.init();
      const file = new File(
        [bytes],
        slugifyFilename(track.title, track.mimeType || "audio/mpeg"),
        { type: track.mimeType || "audio/mpeg" },
      );
      await eng.importFile(file);
      onToast?.(`SAVED "${track.title.toUpperCase()}" TO LAUNCHPAD MY SOUNDS`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save track to Launchpad.");
    } finally {
      setSavingToPads(false);
    }
  }

  async function handleDeleteTrack(track: LoadedTrack) {
    if (activeTrack?.id === track.id) {
      realMusicPlayer.stop();
    }
    bytesCacheRef.current.delete(track.id);
    await deleteStoredRealTrack(track.id);
    if (track.model !== "upload") {
      await fetch(`/api/music/tracks/${track.id}`, { method: "DELETE" }).catch(() => {});
    }
    setTracks((prev) => {
      const next = prev.filter((t) => t.id !== track.id);
      if (activeTrackId === track.id) {
        setActiveTrackId(next[0]?.id ?? null);
      }
      return next;
    });
    onToast?.(`DELETED "${track.title.toUpperCase()}"`);
  }

  function handleCanvasSeek(event: MouseEvent) {
    const canvas = canvasRef.current;
    if (!canvas || !activeTrack || deck.duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    realMusicPlayer.seek(frac * deck.duration);
  }

  return (
    <section
      aria-label="Real-World Studio Music Generator and Mastering Deck"
      data-testid="real-music-studio"
      class="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background"
    >
      <div class="mx-auto flex w-full max-w-[1280px] flex-col gap-5 p-3 sm:gap-6 sm:p-5">
        {/* Top Studio Master Deck — Single Dominant Focal Anchor */}
        <div class="flex flex-col gap-4 rounded-sm border border-outline bg-surface p-4 sm:p-5">
          <div class="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div class="flex flex-col gap-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-on-surface-dim tabular-nums">
                <span class="text-primary">Lyria 3 Real Audio Studio</span>
                <span aria-hidden="true">·</span>
                <span>Studio-Mastered MP3 / WAV Output</span>
                {activeTrack ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeTrack.genre}</span>
                    {activeTrack.bpm ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeTrack.bpm} BPM</span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span>{modelLabel(activeTrack.model)}</span>
                  </>
                ) : null}
              </div>
              <h2
                class="font-display text-2xl font-bold tracking-tight text-on-surface"
                style={{ textWrap: "balance" }}
              >
                {activeTrack ? activeTrack.title : "Generate Real-World Studio Music"}
              </h2>
            </div>

            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                aria-label="Upload local audio track"
                class="hidden"
                onChange={(e) => {
                  const input = e.target as HTMLInputElement;
                  void handleUploadAudio(input.files?.[0]);
                  input.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                class="h-9 rounded-sm border border-outline bg-surface-raised px-3.5 font-label text-xs font-semibold uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
              >
                Upload MP3 / WAV
              </button>
              {onOpenArrange ? (
                <button
                  type="button"
                  onClick={onOpenArrange}
                  class="h-9 rounded-sm border border-outline bg-surface-raised px-3.5 font-label text-xs font-semibold uppercase tracking-wider text-on-surface-dim hover:border-primary hover:text-on-surface whitespace-nowrap shrink-0"
                >
                  MIDI Sequencer
                </button>
              ) : null}
            </div>
          </div>

          {/* Interactive Waveform & Spectrum Deck */}
          <div class="flex flex-col gap-3 rounded-sm border border-outline bg-background p-3.5">
            {activeTrack ? (
              <>
                <canvas
                  ref={canvasRef}
                  data-testid="real-music-waveform"
                  onClick={(e) => handleCanvasSeek(e as unknown as MouseEvent)}
                  class="h-24 w-full cursor-pointer rounded-sm"
                />

                {/* Transport + Actions Row */}
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (deck.playing) {
                          realMusicPlayer.pause();
                        } else {
                          void realMusicPlayer.play();
                        }
                      }}
                      aria-pressed={deck.playing}
                      class="h-9 rounded-sm border border-primary bg-primary px-4 font-label text-xs font-bold uppercase tracking-wider text-[#0a0b10] hover:brightness-110 whitespace-nowrap shrink-0"
                    >
                      {deck.playing ? "Pause" : "Play Track"}
                    </button>
                    <button
                      type="button"
                      onClick={() => realMusicPlayer.seek(0)}
                      class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                    >
                      Restart
                    </button>
                    <button
                      type="button"
                      aria-pressed={deck.loop}
                      onClick={() => realMusicPlayer.setLoop(!deck.loop)}
                      class={`h-9 rounded-sm border px-3 font-label text-xs uppercase tracking-wider whitespace-nowrap shrink-0 ${
                        deck.loop
                          ? "border-primary text-primary bg-surface-raised"
                          : "border-outline text-on-surface-dim bg-surface"
                      }`}
                    >
                      Loop {deck.loop ? "On" : "Off"}
                    </button>
                    <span
                      aria-label="Track playback time"
                      class="font-mono text-xs tabular-nums text-on-surface px-2"
                    >
                      {formatTimeSec(deck.currentTime)} / {formatTimeSec(deck.duration || activeTrack.durationSec)}
                    </span>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    {activeTrack.lyrics ? (
                      <button
                        type="button"
                        aria-expanded={showLyrics}
                        onClick={() => setShowLyrics((v) => !v)}
                        class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                      >
                        {showLyrics ? "Hide Lyrics" : "Lyrics & Notes"}
                      </button>
                    ) : null}
                    {onSendAudioToStems ? (
                      <button
                        type="button"
                        onClick={() => void handleSendToStems(activeTrack)}
                        class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-xs font-semibold text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
                      >
                        Split Stems &amp; MIDI
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={savingToPads}
                      onClick={() => void handleSaveToLaunchpad(activeTrack)}
                      class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-xs text-on-surface hover:border-primary disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {savingToPads ? "Saving..." : "Save to Pads"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadTrack(activeTrack)}
                      class="h-9 rounded-sm border border-primary/80 bg-surface-raised px-3.5 font-label text-xs font-semibold text-primary hover:bg-primary hover:text-[#0a0b10] whitespace-nowrap shrink-0"
                    >
                      Download Audio
                    </button>
                  </div>
                </div>

                {/* Live 3-Band Mastering EQ & Filter Strip */}
                <div class="grid grid-cols-2 gap-3 border-t border-outline pt-3 sm:grid-cols-3 lg:grid-cols-6">
                  <label class="flex flex-col gap-1">
                    <span class="flex justify-between font-mono text-xs text-on-surface-dim tabular-nums">
                      <span>Low EQ</span>
                      <span class="text-on-surface">{deck.lowDb > 0 ? `+${deck.lowDb}` : deck.lowDb} dB</span>
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={deck.lowDb}
                      aria-label="Low EQ gain"
                      onInput={(e) => realMusicPlayer.setEq("low", Number((e.target as HTMLInputElement).value))}
                      class="accent-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="flex justify-between font-mono text-xs text-on-surface-dim tabular-nums">
                      <span>Mid EQ</span>
                      <span class="text-on-surface">{deck.midDb > 0 ? `+${deck.midDb}` : deck.midDb} dB</span>
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={deck.midDb}
                      aria-label="Mid EQ gain"
                      onInput={(e) => realMusicPlayer.setEq("mid", Number((e.target as HTMLInputElement).value))}
                      class="accent-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="flex justify-between font-mono text-xs text-on-surface-dim tabular-nums">
                      <span>High EQ</span>
                      <span class="text-on-surface">{deck.highDb > 0 ? `+${deck.highDb}` : deck.highDb} dB</span>
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={deck.highDb}
                      aria-label="High EQ gain"
                      onInput={(e) => realMusicPlayer.setEq("high", Number((e.target as HTMLInputElement).value))}
                      class="accent-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="flex justify-between font-mono text-xs text-on-surface-dim tabular-nums">
                      <span>Filter</span>
                      <span class="text-on-surface">
                        {deck.filterHz >= 18000 ? "Open" : `${Math.round(deck.filterHz)} Hz`}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={200}
                      max={20000}
                      step={100}
                      value={deck.filterHz}
                      aria-label="Master lowpass filter cutoff"
                      onInput={(e) => realMusicPlayer.setFilterHz(Number((e.target as HTMLInputElement).value))}
                      class="accent-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="flex justify-between font-mono text-xs text-on-surface-dim tabular-nums">
                      <span>Speed</span>
                      <span class="text-on-surface">{deck.playbackRate.toFixed(2)}x</span>
                    </span>
                    <input
                      type="range"
                      min={0.8}
                      max={1.25}
                      step={0.01}
                      value={deck.playbackRate}
                      aria-label="Playback speed"
                      onInput={(e) => realMusicPlayer.setPlaybackRate(Number((e.target as HTMLInputElement).value))}
                      class="accent-primary"
                    />
                  </label>
                  <div class="flex items-end">
                    <button
                      type="button"
                      onClick={() => realMusicPlayer.resetMastering()}
                      class="h-8 w-full rounded-sm border border-outline bg-surface-raised px-2 font-label text-xs text-on-surface-dim hover:border-primary hover:text-on-surface whitespace-nowrap"
                    >
                      Reset EQ
                    </button>
                  </div>
                </div>

                {showLyrics && activeTrack.lyrics ? (
                  <div class="border-t border-outline pt-3">
                    <h3 class="mb-1 font-label text-xs font-semibold uppercase tracking-wider text-primary">
                      Generated Lyrics &amp; Production Notes
                    </h3>
                    <pre class="max-h-40 overflow-y-auto whitespace-pre-wrap font-body text-xs leading-relaxed text-on-surface-dim">
                      {activeTrack.lyrics}
                    </pre>
                  </div>
                ) : null}
              </>
            ) : (
              <div class="flex flex-col items-start justify-between gap-4 py-4 md:flex-row md:items-center">
                <div class="max-w-2xl">
                  <p class="text-sm font-medium text-on-surface">
                    No studio track loaded yet. Generate a real, studio-mastered MP3 with Lyria 3 below — with real drums, live instruments, vocals, and commercial mastering.
                  </p>
                  <p class="mt-1 text-xs text-on-surface-dim">
                    Every track you create is saved automatically to your Studio Library so you can replay, master with live EQ, download MP3, or split into 4 stems and MIDI.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void generateTrack()}
                  class="h-10 rounded-sm border border-primary/80 bg-primary/10 px-5 font-label text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary hover:text-[#0a0b10] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  {generating ? `Mastering (${elapsedSec}s)...` : "Generate Real Demo Track"}
                </button>
              </div>
            )}
          </div>

          {generating ? (
            <div
              role="status"
              class="flex items-center justify-between gap-3 rounded-sm border border-primary/50 bg-background px-4 py-3 font-mono text-xs text-primary tabular-nums"
            >
              <span>
                Composing and mastering real studio audio via {modelLabel(model)}... ({elapsedSec}s)
              </span>
              <span class="text-on-surface-dim">
                {model === "lyria-3-pro-preview" ? "Full songs take ~30–75s" : "30s clips take ~15–35s"}
              </span>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              class="rounded-sm border border-danger/60 bg-danger/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
            >
              {error}
            </div>
          ) : null}
        </div>

        {/* Two-Column Studio Workspace: Prompt Composer + One-Click Real Presets */}
        <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1.15fr_1fr]">
          {/* Left: Custom Studio Prompt Composer */}
          <form
            aria-label="Generate custom real music track"
            onSubmit={(e) => {
              e.preventDefault();
              void generateTrack();
            }}
            class="flex flex-col gap-4 rounded-sm border border-outline bg-surface p-5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline pb-3">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Studio Music Composer
              </h3>

              {/* Model Segmented Control */}
              <div
                role="group"
                aria-label="Track length model"
                class="inline-flex rounded-sm border border-outline bg-background p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={model === "lyria-3-clip-preview"}
                  onClick={() => setModel("lyria-3-clip-preview")}
                  class={`rounded-sm px-3 py-1 font-label text-xs font-semibold whitespace-nowrap ${
                    model === "lyria-3-clip-preview"
                      ? "bg-primary text-[#0a0b10]"
                      : "text-on-surface-dim hover:text-on-surface"
                  }`}
                >
                  30s Clip
                </button>
                <button
                  type="button"
                  aria-pressed={model === "lyria-3-pro-preview"}
                  onClick={() => setModel("lyria-3-pro-preview")}
                  class={`rounded-sm px-3 py-1 font-label text-xs font-semibold whitespace-nowrap ${
                    model === "lyria-3-pro-preview"
                      ? "bg-primary text-[#0a0b10]"
                      : "text-on-surface-dim hover:text-on-surface"
                  }`}
                >
                  Full Song
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_172px_84px]">
              <label class="flex flex-col gap-1">
                <span class="font-label text-xs text-on-surface-dim">Track Title</span>
                <input
                  type="text"
                  value={title}
                  maxLength={90}
                  onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                  placeholder="e.g. Solar Horizon"
                  class="h-9 rounded-sm border border-outline bg-background px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label class="flex flex-col gap-1">
                <span class="font-label text-xs text-on-surface-dim">Genre</span>
                <input
                  type="text"
                  value={genre}
                  maxLength={60}
                  onInput={(e) => setGenre((e.target as HTMLInputElement).value)}
                  placeholder="Psytrance, Jazz..."
                  class="h-9 rounded-sm border border-outline bg-background px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label class="flex flex-col gap-1">
                <span class="font-label text-xs text-on-surface-dim">BPM</span>
                <input
                  type="number"
                  min={50}
                  max={200}
                  value={bpm}
                  onInput={(e) => setBpm(Number((e.target as HTMLInputElement).value) || 120)}
                  class="h-9 rounded-sm border border-outline bg-background px-3 font-mono text-sm tabular-nums text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            <label class="flex flex-col gap-1.5">
              <span class="font-label text-xs text-on-surface-dim">
                Describe Instruments, Production Style, Mood &amp; Mix
              </span>
              <textarea
                rows={4}
                value={prompt}
                maxLength={2000}
                onInput={(e) => setPrompt((e.target as HTMLTextAreaElement).value)}
                placeholder="Describe the real-world song: instruments, drums, vocal style, tempo, key, studio atmosphere..."
                class="rounded-sm border border-outline bg-background p-3 text-sm leading-relaxed text-on-surface placeholder:text-on-surface-dim/70 focus:border-primary focus:outline-none"
              />
            </label>

            <div class="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Vocal arrangement"
                class="inline-flex rounded-sm border border-outline bg-background p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={instrumental}
                  onClick={() => setInstrumental(true)}
                  class={`rounded-sm px-3 py-1 font-label text-xs font-semibold whitespace-nowrap ${
                    instrumental
                      ? "bg-primary text-[#0a0b10]"
                      : "text-on-surface-dim hover:text-on-surface"
                  }`}
                >
                  Instrumental
                </button>
                <button
                  type="button"
                  aria-pressed={!instrumental}
                  onClick={() => setInstrumental(false)}
                  class={`rounded-sm px-3 py-1 font-label text-xs font-semibold whitespace-nowrap ${
                    !instrumental
                      ? "bg-primary text-[#0a0b10]"
                      : "text-on-surface-dim hover:text-on-surface"
                  }`}
                >
                  With Vocals
                </button>
              </div>

              <button
                type="submit"
                disabled={generating}
                class="h-10 rounded-sm border border-primary bg-primary px-6 font-label text-xs font-bold uppercase tracking-wider text-[#0a0b10] hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {generating ? `Generating (${elapsedSec}s)...` : "Generate Real Music"}
              </button>
            </div>

            {!instrumental ? (
              <label class="flex flex-col gap-1.5 border-t border-outline pt-3">
                <span class="font-label text-xs text-on-surface-dim">
                  Custom Lyrics (Optional — leave blank to let Lyria write vocals)
                </span>
                <textarea
                  rows={3}
                  value={lyricsInput}
                  maxLength={1200}
                  onInput={(e) => setLyricsInput((e.target as HTMLTextAreaElement).value)}
                  placeholder="Write chorus or verse lines to be sung in the track..."
                  class="rounded-sm border border-outline bg-background p-3 text-sm leading-relaxed text-on-surface placeholder:text-on-surface-dim/70 focus:border-primary focus:outline-none"
                />
              </label>
            ) : null}
          </form>

          {/* Right: One-Click Real-World Studio Demo Presets */}
          <div class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-5">
            <div class="flex items-center justify-between gap-2 border-b border-outline pb-3">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Real-World Studio Demo Presets
              </h3>
              <span class="font-mono text-xs text-on-surface-dim">6 commercial styles</span>
            </div>

            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {REAL_MUSIC_PRESETS.map((preset) => {
                const selected = selectedPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    class={`flex flex-col justify-between gap-2.5 rounded-sm border p-3.5 transition-colors ${
                      selected
                        ? "border-primary bg-surface-raised"
                        : "border-outline bg-background/70 hover:border-on-surface-dim"
                    }`}
                  >
                    <div class="flex flex-col gap-1">
                      <div class="flex items-center justify-between gap-2 font-mono text-xs text-on-surface-dim tabular-nums">
                        <span style={{ color: preset.accentColor }}>{preset.genre}</span>
                        <span>
                          {preset.bpm} BPM · {preset.instrumental ? "Inst" : "Vocal"}
                        </span>
                      </div>
                      <h4 class="font-label text-xs font-semibold text-on-surface">
                        {preset.title}
                      </h4>
                      <p class="text-xs leading-relaxed text-on-surface-dim">
                        {preset.summary}
                      </p>
                    </div>

                    <div class="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => applyPreset(preset)}
                        class="h-8 flex-1 rounded-sm border border-outline bg-surface px-2.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap"
                      >
                        Load Brief
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => {
                          applyPreset(preset);
                          void generateTrack({
                            title: preset.title,
                            genre: preset.genre,
                            bpm: preset.bpm,
                            prompt: preset.prompt,
                            instrumental: preset.instrumental,
                          });
                        }}
                        class="h-8 flex-1 rounded-sm border border-primary/80 bg-surface-raised px-2.5 font-label text-xs font-semibold text-primary hover:bg-primary hover:text-[#0a0b10] disabled:opacity-50 whitespace-nowrap"
                      >
                        Generate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Saved Studio Track Library */}
        <section
          aria-label="Studio Track Library"
          class="flex flex-col gap-3 rounded-sm border border-outline bg-surface p-5"
        >
          <div class="flex items-center justify-between gap-2 border-b border-outline pb-3">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Studio Track Library
            </h3>
            <span class="font-mono text-xs tabular-nums text-on-surface-dim">
              {tracks.length} {tracks.length === 1 ? "track" : "tracks"} saved locally
            </span>
          </div>

          {tracks.length === 0 ? (
            <p class="py-4 text-sm text-on-surface-dim">
              Generated Lyria 3 masters and uploaded MP3/WAV tracks appear here and persist across reloads.
            </p>
          ) : (
            <div class="divide-y divide-outline">
              {tracks.map((track) => {
                const isSelected = activeTrack?.id === track.id;
                const isThisPlaying = isSelected && deck.playing;
                return (
                  <div
                    key={track.id}
                    class={`flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center ${
                      isSelected ? "text-on-surface" : "text-on-surface-dim"
                    }`}
                  >
                    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div class="flex items-center gap-2">
                        <span class="truncate font-label text-sm font-semibold text-on-surface">
                          {track.title}
                        </span>
                        {isSelected ? (
                          <span class="font-mono text-xs text-primary">
                            {isThisPlaying ? "Playing" : "Loaded"}
                          </span>
                        ) : null}
                      </div>
                      <div class="flex flex-wrap items-center gap-2 font-mono text-xs text-on-surface-dim tabular-nums">
                        <span>{track.genre}</span>
                        {track.bpm ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{track.bpm} BPM</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>{modelLabel(track.model)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(track.sizeBytes)}</span>
                        {track.durationSec ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatTimeSec(track.durationSec)}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isThisPlaying) {
                            realMusicPlayer.pause();
                          } else if (isSelected) {
                            void realMusicPlayer.play();
                          } else {
                            void selectTrack(track, true);
                          }
                        }}
                        class={`h-8 rounded-sm border px-3 font-label text-xs font-semibold uppercase whitespace-nowrap ${
                          isThisPlaying
                            ? "border-primary bg-primary text-[#0a0b10]"
                            : "border-outline bg-surface-raised text-on-surface hover:border-primary"
                        }`}
                      >
                        {isThisPlaying ? "Pause" : "Play"}
                      </button>
                      {onSendAudioToStems ? (
                        <button
                          type="button"
                          onClick={() => void handleSendToStems(track)}
                          class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap"
                        >
                          Stems
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void handleDownloadTrack(track)}
                        class="h-8 rounded-sm border border-outline bg-surface-raised px-2.5 font-label text-xs text-on-surface hover:border-primary whitespace-nowrap"
                      >
                        Download
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${track.title}`}
                        onClick={() => void handleDeleteTrack(track)}
                        class="h-8 rounded-sm border border-outline bg-surface px-2.5 font-label text-xs text-on-surface-dim hover:border-danger hover:text-rose-300 whitespace-nowrap"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
