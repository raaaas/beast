import { useEffect, useMemo, useRef } from "preact/hooks";
import { dawAudioEngine } from "../../daw/audioEngine";
import { getActiveSection } from "../../daw/presets";
import type { GsPattern, GsSong, GsTrack, KeyParamMode } from "../../daw/types";

export interface DemoShowcasePanelProps {
  song: GsSong;
  templateId: string;
  isPlaying: boolean;
  playheadBeat: number;
  exportingWav: boolean;
  onPlayToggle: () => void;
  onJumpToSection: (startBeat: number) => void;
  onSelectTemplate: (templateId: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onOpenArrange: (startBeat?: number) => void;
  onOpenPianoRoll: (patternId?: string, paramMode?: KeyParamMode) => void;
  onOpenSynth: (synthId?: string, auditionMidi?: number) => void;
  onOpenMixer: (channelId?: string) => void;
  onExportWav: () => void;
  onExportMidi: () => void;
  onSendToWalzer: () => void;
  onAuditionStem: (opts: {
    type: "synth" | "drums";
    synthId: string;
    dest: string;
    midi: number;
  }) => void;
}

const FEATURED_DEMOS = [
  { id: "midnight", label: "Midnight Horizon", meta: "124 BPM · Melodic Techno" },
  { id: "velvet", label: "Velvet Lounge", meta: "116 BPM · Deep Rhodes House" },
  { id: "psy2026", label: "Solar Horizon", meta: "140 BPM · Modern Psytrance" },
  { id: "berlin", label: "Midnight Grid", meta: "136 BPM · Berlin Techno" },
] as const;

interface DemoMetaCopy {
  kicker: string;
  keySignature: string;
  summary: string;
}

function getDemoCopy(song: GsSong): DemoMetaCopy {
  if (song.id === "gs-midnight-horizon-124") {
    return {
      kicker: "Studio Master · Analog & Sidechain",
      keySignature: "D Minor · Dm9–Bbmaj9–Fmaj7–Am7",
      summary:
        "A full 16-bar melodic techno production synthesized live in your browser with cascaded 24dB analog ladder filters, stereo unison detuning, kick-triggered sidechain pumping, studio drums, ping-pong tape echo, and damped hall reverb.",
    };
  }
  if (song.id === "gs-velvet-lounge-116") {
    return {
      kicker: "Studio Master · Electric Rhodes House",
      keySignature: "F Minor · Fm9–Dbmaj9–Abmaj7–Cm7",
      summary:
        "A silky 116 BPM late-night deep house arrangement pairing warm electric Rhodes chords and sidechained sub-bass with organic percussion, stereo dotted-8th delay, and cathedral string pads.",
    };
  }
  if (song.id === "gs-psy2026-140") {
    return {
      kicker: "Studio Master · Mainstage Psytrance",
      keySignature: "F# Phrygian Dominant",
      summary:
        "A 16-bar 140 BPM festival psytrance track moving from an atmospheric Phrygian intro and lowpass-swept snare build into a tight rolling bass drop and gated synth climax.",
    };
  }
  return {
    kicker: "BEAST Native DAW Composition",
    keySignature: `${Math.round(song.bpm)} BPM Live Arrangement`,
    summary:
      "Multi-track studio arrangement powered by BEAST's polyphonic analog synthesizer, 8-voice studio percussion kit, kick-triggered sidechain bus, per-note filter automation, and master bus glue.",
  };
}

interface DerivedStem {
  track: GsTrack;
  type: "synth" | "drums";
  synthId: string;
  dest: string;
  patternId: string;
  subtitle: string;
  auditionMidi: number;
}

function deriveStems(song: GsSong): DerivedStem[] {
  const tracks = Object.values(song.tracks).sort((a, b) => a.order - b.order);
  const blocks = Object.values(song.blocks);

  return tracks.map((track) => {
    const trackBlocks = blocks
      .filter((b) => b.trackId === track.id)
      .sort((a, b) => a.when - b.when);
    const primaryPat: GsPattern | undefined =
      (trackBlocks[0] && song.patterns[trackBlocks[0].patternId]) ||
      Object.values(song.patterns)[0];

    if (!primaryPat) {
      return {
        track,
        type: "drums",
        synthId: "drums",
        dest: "ch-drums",
        patternId: "",
        subtitle: "Empty track",
        auditionMidi: 36,
      };
    }

    const keys = Object.values(primaryPat.keys).sort((a, b) => a.when - b.when);
    const firstMidi =
      primaryPat.type === "drums"
        ? (keys.find((k) => k.key === 36)?.key ?? keys[0]?.key ?? 36)
        : (keys[0]?.key ?? 60);

    const synth = primaryPat.type === "synth" ? song.synths[primaryPat.synthId] : undefined;
    const bus = song.channels[primaryPat.dest];
    const subtitle =
      primaryPat.type === "drums"
        ? `Studio Kit · ${bus?.name ?? "Drums"}`
        : `${synth?.name ?? "Analog Synth"} · ${bus?.name ?? "Bus"}`;

    return {
      track,
      type: primaryPat.type,
      synthId: primaryPat.synthId,
      dest: primaryPat.dest,
      patternId: primaryPat.id,
      subtitle,
      auditionMidi: firstMidi,
    };
  });
}

function MasterAudioScope({ isPlaying }: { isPlaying: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let rafId = 0;
    const freqData = new Uint8Array(128);
    const timeData = new Uint8Array(256);

    const draw = (ts: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || 420;
        const cssH = canvas.clientHeight || 86;
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.fillStyle = "#0A0B10";
          ctx.fillRect(0, 0, cssW, cssH);

          // Subtle studio grid lines
          ctx.strokeStyle = "rgba(42, 46, 61, 0.45)";
          ctx.lineWidth = 1;
          for (let i = 1; i <= 3; i++) {
            const y = Math.round((cssH / 4) * i) + 0.5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(cssW, y);
            ctx.stroke();
          }

          const analyser = dawAudioEngine.getChannelAnalyser("main");
          const barCount = 40;
          const gap = 3;
          const barW = Math.max(2, (cssW - gap * (barCount + 1)) / barCount);

          if (isPlaying && analyser) {
            analyser.getByteFrequencyData(freqData);
            analyser.getByteTimeDomainData(timeData);

            // Spectrum bars
            for (let i = 0; i < barCount; i++) {
              const bin = Math.min(freqData.length - 1, Math.floor(Math.pow(i / barCount, 1.35) * 84));
              const norm = freqData[bin]! / 255;
              const h = Math.max(3, norm * (cssH - 14));
              const x = gap + i * (barW + gap);
              const y = cssH - h - 4;
              ctx.fillStyle = norm > 0.78 ? "#22E4FF" : norm > 0.45 ? "#B6FF3B" : "rgba(182, 255, 59, 0.58)";
              ctx.fillRect(x, y, barW, h);
            }

            // Crisp stereo waveform ribbon overlay
            ctx.beginPath();
            ctx.strokeStyle = "rgba(232, 234, 242, 0.85)";
            ctx.lineWidth = 1.5;
            const step = cssW / timeData.length;
            for (let i = 0; i < timeData.length; i++) {
              const v = (timeData[i]! - 128) / 128;
              const x = i * step;
              const y = cssH * 0.48 + v * (cssH * 0.36);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          } else {
            // Calm studio standby floor bars
            const phase = ts * 0.0014;
            for (let i = 0; i < barCount; i++) {
              const wave = 0.5 + 0.5 * Math.sin(phase + i * 0.28);
              const h = 4 + wave * 8;
              const x = gap + i * (barW + gap);
              const y = cssH - h - 4;
              ctx.fillStyle = "rgba(139, 145, 167, 0.28)";
              ctx.fillRect(x, y, barW, h);
            }
            ctx.beginPath();
            ctx.strokeStyle = "rgba(182, 255, 59, 0.35)";
            ctx.lineWidth = 1;
            ctx.moveTo(0, cssH * 0.5);
            ctx.lineTo(cssW, cssH * 0.5);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="demo-master-scope"
      aria-label="Live master spectrum and waveform analyzer"
      class="h-[86px] w-full rounded-sm border border-outline bg-background"
    />
  );
}

export function DemoShowcasePanel({
  song,
  templateId,
  isPlaying,
  playheadBeat,
  exportingWav,
  onPlayToggle,
  onJumpToSection,
  onSelectTemplate,
  onToggleTrackMute,
  onOpenArrange,
  onOpenPianoRoll,
  onOpenSynth,
  onOpenMixer,
  onExportWav,
  onExportMidi,
  onSendToWalzer,
  onAuditionStem,
}: DemoShowcasePanelProps) {
  const sections = song.sections ?? [];
  const activeSection = getActiveSection(song, playheadBeat);
  const totalBars = Math.max(1, Math.ceil(song.duration / song.beatsPerMeasure));
  const synthCount = Object.keys(song.synths).length;
  const channelCount = Object.keys(song.channels).length;
  const meta = getDemoCopy(song);

  const stems = useMemo(() => deriveStems(song), [song]);

  // Resolve smart deep-link targets for the currently loaded song
  const bassBuildPatternId =
    song.patterns["pat-mh-bass-build"]?.id ??
    song.patterns["pat-psy-bass-build"]?.id ??
    Object.values(song.patterns).find((p) => p.type === "synth")?.id;
  const leadSynth =
    song.synths["syn-mh-lead"] ??
    song.synths["syn-psy-acid"] ??
    Object.values(song.synths)[0];
  const chordsChannelId =
    song.channels["ch-pluck"]?.id ??
    song.channels["ch-acid"]?.id ??
    Object.keys(song.channels).find((c) => c !== "main") ??
    "main";

  const studioShortcuts = [
    {
      num: "01.",
      title: "Full Multi-Track Arrangement",
      body: "Inspect all 6 arranged tracks across 16 bars. Click any beat slot to paint patterns, drag blocks across chapters, or resize loops live while playing.",
      cta: "Open Arrangement",
      onAction: () => onOpenArrange(0),
    },
    {
      num: "02.",
      title: "Per-Note Lowpass Filter Sweep",
      body: "Open the bass build pattern in Piano Roll to see per-note Lowpass automation climbing smoothly from dark sub warmth into the full drop.",
      cta: "Open Bass Filter Sweep",
      onAction: () => onOpenPianoRoll(bassBuildPatternId, "lowpass"),
    },
    {
      num: "03.",
      title: "Cascaded 24dB Analog Synth Lab",
      body: `Shape ${leadSynth?.name ?? "any synth"} with multi-oscillator detune, stereo spread, dual-stage resonant ladder filter, ADSR envelope, and LFO modulation.`,
      cta: `Edit ${leadSynth?.name ?? "Synth"}`,
      onAction: () => onOpenSynth(leadSynth?.id, 69),
    },
    {
      num: "04.",
      title: "Sidechained Console, Tape Echo & Hall Reverb",
      body: "Mix every instrument bus with live VU meters, kick-triggered sidechain pumping, tempo-synced ping-pong delay, damped hall reverb, and master bus glue.",
      cta: "Open Mixer & FX",
      onAction: () => onOpenMixer(chordsChannelId),
    },
    {
      num: "05.",
      title: "Offline 44.1kHz Stereo WAV & MIDI Export",
      body: "Render the complete arrangement offline through the exact mastering and FX chain into a studio WAV file, or export separated multi-track MIDI.",
      cta: exportingWav ? "Rendering WAV..." : "Bounce Stereo WAV",
      secondaryCta: "Export MIDI",
      onAction: onExportWav,
      onSecondaryAction: onExportMidi,
    },
    {
      num: "06.",
      title: "Live Performance Bridge to Walzer Stage",
      body: "Send this entire DAW arrangement straight into BEAST's Walzer live-coding engine to remix patterns in real time alongside PADS and PLAY.",
      cta: "Send to Walzer",
      onAction: onSendToWalzer,
    },
  ];

  const activeBar = Math.min(totalBars, Math.floor(playheadBeat / song.beatsPerMeasure) + 1);
  const overallProgressPct = Math.max(0, Math.min(100, (playheadBeat / Math.max(1, song.duration)) * 100));

  return (
    <section
      aria-label="BEAST Studio Real-World Music Demo Showcase"
      data-testid="daw-showcase-panel"
      class="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background"
    >
      <div class="mx-auto flex w-full max-w-[1260px] flex-col gap-5 p-4 sm:p-5">
        {/* Hero Master Studio Deck */}
        <div class="flex flex-col gap-4 rounded-sm border border-outline bg-surface p-5">
          {/* Studio Demo Switcher Row */}
          <div class="flex flex-col gap-2.5 border-b border-outline pb-4 xl:flex-row xl:items-center xl:justify-between">
            <div class="flex flex-wrap items-center gap-2 font-mono text-xs text-on-surface-dim tabular-nums min-w-0">
              <span class="font-semibold text-primary whitespace-nowrap">{meta.kicker}</span>
              <span aria-hidden="true">·</span>
              <span class="whitespace-nowrap">{Math.round(song.bpm)} BPM</span>
              <span aria-hidden="true">·</span>
              <span class="truncate">{meta.keySignature}</span>
            </div>

            <div
              role="group"
              aria-label="Switch live studio demo track"
              class="flex flex-wrap items-center gap-1.5 shrink-0 xl:flex-nowrap"
            >
              {FEATURED_DEMOS.map((demo) => {
                const selected = templateId === demo.id;
                return (
                  <button
                    key={demo.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectTemplate(demo.id)}
                    class={`rounded-sm border px-2.5 py-1 font-label text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? "border-primary bg-surface-raised text-primary"
                        : "border-outline bg-background text-on-surface-dim hover:border-on-surface/50 hover:text-on-surface"
                    }`}
                  >
                    {demo.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Title + Live Master Spectrum + Primary Controls */}
          <div class="grid grid-cols-1 gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-end">
            <div class="flex flex-col gap-2.5">
              <h2
                class="font-display text-2xl font-bold tracking-tight text-on-surface sm:text-3xl"
                style={{ textWrap: "balance" }}
              >
                {song.name}
              </h2>
              <p class="max-w-2xl text-sm leading-relaxed text-on-surface-dim">{meta.summary}</p>

              <div class="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onPlayToggle}
                  aria-pressed={isPlaying}
                  class={`h-10 rounded-sm border px-5 font-label text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
                    isPlaying
                      ? "border-primary bg-surface-raised text-primary hover:bg-primary/15"
                      : "border-primary bg-primary text-[#0A0B10] hover:brightness-110"
                  }`}
                >
                  {isPlaying ? "Stop Demo" : "Play Full Demo"}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenArrange(0)}
                  class="h-10 rounded-sm border border-outline bg-surface-raised px-4 font-label text-xs font-semibold uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
                >
                  Open Arrangement
                </button>
                <button
                  type="button"
                  disabled={exportingWav}
                  onClick={onExportWav}
                  class="h-10 rounded-sm border border-outline bg-background px-3.5 font-label text-xs font-semibold uppercase tracking-wider text-on-surface-dim hover:border-primary hover:text-on-surface disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {exportingWav ? "Bouncing..." : "Bounce WAV"}
                </button>
              </div>
            </div>

            {/* Live Master Scope + Bar Progress */}
            <div class="flex flex-col gap-2">
              <div class="flex items-center justify-between font-mono text-xs tabular-nums text-on-surface-dim">
                <span>
                  {isPlaying && activeSection
                    ? activeSection.name
                    : `${totalBars} bars · ${synthCount} analog synths · ${channelCount} buses`}
                </span>
                <span class={isPlaying ? "text-primary" : "text-on-surface-dim"}>
                  Bar {String(activeBar).padStart(2, "0")}/{totalBars}
                </span>
              </div>
              <MasterAudioScope isPlaying={isPlaying} />
              <div class="h-1 w-full overflow-hidden rounded-sm bg-background" aria-hidden="true">
                <div
                  class="h-full bg-primary transition-all duration-100"
                  style={{ width: `${isPlaying ? overallProgressPct : 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Interactive 4-Chapter Arrangement Scrubber */}
        {sections.length > 0 ? (
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Song Chapters · Click any chapter to jump &amp; play immediately
              </h3>
              <span class="font-mono text-xs tabular-nums text-on-surface-dim">
                {isPlaying && activeSection
                  ? `Playing: ${activeSection.name}`
                  : `${sections.length} chapters · Bars 1–${totalBars}`}
              </span>
            </div>

            <div class="grid grid-cols-1 divide-y divide-outline rounded-sm border border-outline bg-surface md:grid-cols-4 md:divide-x md:divide-y-0">
              {sections.map((sec) => {
                const startBar = Math.floor(sec.startBeat / song.beatsPerMeasure) + 1;
                const endBar = Math.ceil(sec.endBeat / song.beatsPerMeasure);
                const isCurrent = isPlaying && activeSection?.id === sec.id;
                const progressPct = isCurrent
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        ((playheadBeat - sec.startBeat) / Math.max(1, sec.endBeat - sec.startBeat)) *
                          100,
                      ),
                    )
                  : 0;

                return (
                  <button
                    key={sec.id}
                    type="button"
                    aria-label={`Jump and play ${sec.name} (Bars ${startBar} to ${endBar})`}
                    aria-pressed={isCurrent}
                    onClick={() => onJumpToSection(sec.startBeat)}
                    class={`relative flex flex-col justify-between gap-2 p-4 text-left transition-colors hover:bg-surface-raised ${
                      isCurrent ? "bg-surface-raised" : ""
                    }`}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="font-label text-xs font-semibold tracking-wide"
                        style={{ color: sec.color }}
                      >
                        {sec.name}
                      </span>
                      <span class="font-mono text-xs tabular-nums text-on-surface-dim">
                        Bars {startBar}–{endBar}
                      </span>
                    </div>
                    <p class="text-xs leading-relaxed text-on-surface-dim">{sec.subtitle}</p>
                    <div
                      class="h-1 w-full overflow-hidden rounded-sm bg-background"
                      aria-hidden="true"
                    >
                      <div
                        class="h-full transition-all duration-100"
                        style={{
                          width: isCurrent ? `${progressPct}%` : "0%",
                          backgroundColor: sec.color,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Interactive Live Stem Console & Audition Pads */}
        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Live Stem Performance Deck · Mute or audition every layer in real time
            </h3>
            <span class="font-mono text-xs text-on-surface-dim">
              {stems.filter((s) => s.track.toggle).length}/{stems.length} stems active
            </span>
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {stems.map((stem) => {
              const active = stem.track.toggle;
              return (
                <div
                  key={stem.track.id}
                  class={`flex flex-col justify-between gap-3 rounded-sm border p-3.5 transition-colors ${
                    active
                      ? "border-outline bg-surface"
                      : "border-outline/60 bg-background/60 opacity-70"
                  }`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-2">
                      <span
                        class="h-3 w-1 shrink-0 rounded-sm"
                        style={{ backgroundColor: stem.track.color }}
                        aria-hidden="true"
                      />
                      <div class="min-w-0">
                        <div class="truncate font-label text-xs font-semibold text-on-surface">
                          {stem.track.name}
                        </div>
                        <div class="truncate font-mono text-xs text-on-surface-dim">
                          {stem.subtitle}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-pressed={active}
                      aria-label={`${active ? "Mute" : "Unmute"} ${stem.track.name}`}
                      onClick={() => onToggleTrackMute(stem.track.id)}
                      class={`rounded-sm border px-2 py-0.5 font-mono text-xs uppercase transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? "border-primary/60 bg-surface-raised text-primary hover:bg-primary hover:text-[#0A0B10]"
                          : "border-outline bg-background text-on-surface-dim hover:border-on-surface hover:text-on-surface"
                      }`}
                    >
                      {active ? "On" : "Muted"}
                    </button>
                  </div>

                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Audition ${stem.track.name}`}
                      onClick={() =>
                        onAuditionStem({
                          type: stem.type,
                          synthId: stem.synthId,
                          dest: stem.dest,
                          midi: stem.auditionMidi,
                        })
                      }
                      class="flex-1 rounded-sm border border-outline bg-surface-raised px-2.5 py-1.5 font-label text-xs font-semibold text-on-surface transition-colors hover:border-primary hover:text-primary active:scale-[0.99]"
                    >
                      Audition Hit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        stem.type === "synth"
                          ? onOpenSynth(stem.synthId, stem.auditionMidi)
                          : onOpenPianoRoll(stem.patternId)
                      }
                      class="rounded-sm border border-outline bg-background px-2.5 py-1.5 font-label text-xs text-on-surface-dim transition-colors hover:border-on-surface hover:text-on-surface whitespace-nowrap shrink-0"
                    >
                      {stem.type === "synth" ? "Synth" : "Pattern"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Interactive Studio Shortcuts */}
        <div class="flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Dive Into Any Studio Tool
            </h3>
            <span class="font-mono text-xs text-on-surface-dim">
              100% live native synthesis · Zero external APIs needed
            </span>
          </div>

          <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {studioShortcuts.map((step) => (
              <article
                key={step.num}
                class="flex flex-col justify-between gap-3 rounded-sm border border-outline bg-surface p-4"
              >
                <div class="flex flex-col gap-1.5">
                  <h4 class="font-label text-sm font-semibold text-on-surface">
                    <span class="mr-1.5 font-mono text-xs text-primary">{step.num}</span>
                    {step.title}
                  </h4>
                  <p class="text-xs leading-relaxed text-on-surface-dim">{step.body}</p>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={step.onAction}
                    disabled={step.num === "05." && exportingWav}
                    class="rounded-sm border border-primary/70 bg-surface-raised px-3 py-1.5 font-label text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-[#0A0B10] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {step.cta}
                  </button>
                  {step.secondaryCta && step.onSecondaryAction ? (
                    <button
                      type="button"
                      onClick={step.onSecondaryAction}
                      class="rounded-sm border border-outline bg-surface-raised px-3 py-1.5 font-label text-xs text-on-surface transition-colors hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
                    >
                      {step.secondaryCta}
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
