import { getActiveSection } from "../../daw/presets";
import type { GsSong, KeyParamMode } from "../../daw/types";

export interface DemoShowcasePanelProps {
  song: GsSong;
  isPlaying: boolean;
  playheadBeat: number;
  exportingWav: boolean;
  isPsy2026Loaded: boolean;
  onPlayToggle: () => void;
  onJumpToSection: (startBeat: number) => void;
  onLoadPsy2026: () => void;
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

const SOUND_AUDITION_PADS = [
  {
    id: "aud-kick",
    label: "Psy Kick 140",
    detail: "F#1 tuned 909",
    color: "#FF2E9A",
    type: "drums" as const,
    synthId: "drums",
    dest: "ch-drums",
    midi: 36,
  },
  {
    id: "aud-bass",
    label: "Sub-Saw Bass",
    detail: "K-B-B-B F#1",
    color: "#B6FF3B",
    type: "synth" as const,
    synthId: "syn-psy-bass",
    dest: "ch-bass",
    midi: 42,
  },
  {
    id: "aud-acid",
    label: "Acid 303 Squelch",
    detail: "Resonant F#3",
    color: "#FFB020",
    type: "synth" as const,
    synthId: "syn-psy-acid",
    dest: "ch-acid",
    midi: 54,
  },
  {
    id: "aud-lead",
    label: "Futuristic FM Lead",
    detail: "Detuned C#4",
    color: "#22E4FF",
    type: "synth" as const,
    synthId: "syn-psy-lead",
    dest: "ch-lead",
    midi: 73,
  },
  {
    id: "aud-pad",
    label: "Phrygian Atmos Pad",
    detail: "Cathedral F#3",
    color: "#9B6BFF",
    type: "synth" as const,
    synthId: "syn-psy-pad",
    dest: "ch-pad",
    midi: 54,
  },
] as const;

const CAPABILITY_PILLARS = [
  {
    title: "Multi-Oscillator Synthesis & 909 Drums",
    description:
      "Stack up to 4 detuned and panned oscillators per patch with ADSR, resonant lowpass envelope, LFO modulation, live waveform scope, and an 8-voice synthesized 909/FM percussion kit.",
  },
  {
    title: "Arrangement Timeline & Per-Note Expression",
    description:
      "Compose full multi-section arrangements with clickable pattern blocks, polyphonic piano roll editing, and individual per-note Gain, Pan, Lowpass, and Highpass automation lanes.",
  },
  {
    title: "Mixing Console, Live Meters & Channel FX",
    description:
      "Route instruments across dedicated stereo buses with live peak VU meters, Mute/Solo, master bus compression, and stackable Filter, Delay, Reverb, and Distortion processors.",
  },
  {
    title: "Studio Exports & BEAST Live Stage Handoff",
    description:
      "Save portable .gs project files, bounce offline 44.1kHz stereo WAV masters, export multi-track Standard MIDI (.mid), or compile straight into BEAST Walzer live-coding and DJ decks.",
  },
] as const;

export function DemoShowcasePanel({
  song,
  isPlaying,
  playheadBeat,
  exportingWav,
  isPsy2026Loaded,
  onPlayToggle,
  onJumpToSection,
  onLoadPsy2026,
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

  const guidedSteps = [
    {
      num: "01.",
      title: "Cinematic Intro & Section Flow",
      body: "Start from Bars 1–4 where the F# Phrygian pad, dotted-8th FM echoes, and filtered sub pulse build space before the 16th snare roll launches into Drop A at Bar 9. Click any empty beat in Arrangement to paint patterns or mute tracks live.",
      cta: "Inspect Arrangement",
      onAction: () => onOpenArrange(0),
    },
    {
      num: "02.",
      title: "Rolling K-B-B-B Bass & Filter Sweep",
      body: "Open the Bass Build pattern to inspect how modern 2026 psytrance sweeps tension into the drop using per-note Lowpass automation—climbing smoothly from 24% to 100% across two bars while staying locked to the kick.",
      cta: "Open Bass Filter Sweep",
      onAction: () => onOpenPianoRoll("pat-psy-bass-build", "lowpass"),
    },
    {
      num: "03.",
      title: "303 Acid Squelch & Multi-Osc Sound Design",
      body: "Inspect the Acid 303 Squelch patch in the Synth panel: dual sawtooth and octave-up square oscillators drive a resonant 13.8 Q lowpass filter modulated by a tempo-synced 4.67 Hz sawtooth LFO.",
      cta: "Open Acid 303 Synth",
      onAction: () => onOpenSynth("syn-psy-acid", 54),
    },
    {
      num: "04.",
      title: "6-Bus Console, Master Glue & Synced FX",
      body: "Each stem hits its own mixer bus with tailored processing—warm drive on Psy Bass, 321ms dotted-8th delay on Acid 303 and FM Lead, 3.4s cathedral reverb on Atmos Pad, and a master bus compressor.",
      cta: "Open Mixer & FX",
      onAction: () => onOpenMixer("ch-acid"),
    },
    {
      num: "05.",
      title: "Offline WAV Master & Multi-Track MIDI",
      body: "Render the complete 16-bar arrangement offline through the full Web Audio mixer and FX graph into a stereo 16-bit WAV file, or export separated MIDI tracks for external studio DAWs.",
      cta: exportingWav ? "Rendering WAV..." : "Bounce Stereo WAV",
      secondaryCta: "Export MIDI",
      onAction: onExportWav,
      onSecondaryAction: onExportMidi,
    },
    {
      num: "06.",
      title: "Live Performance Bridge to BEAST Walzer",
      body: "Take your finished DAW arrangement directly onto the live stage: compile every track, synth cutoff, and FX send into BEAST's Walzer live-coding engine, or perform alongside the PADS, PLAY, and SET tabs.",
      cta: "Send Demo to Walzer",
      onAction: onSendToWalzer,
    },
  ];

  return (
    <section
      aria-label="Solar Horizon 2026 Psytrance Demo Showcase and Guide"
      data-testid="daw-showcase-panel"
      class="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background"
    >
      <div class="mx-auto flex w-full max-w-[1260px] flex-col gap-6 p-5">
        {/* Hero Intro Band */}
        <div class="flex flex-col justify-between gap-5 rounded-sm border border-outline bg-surface p-5 lg:flex-row lg:items-end">
          <div class="flex max-w-3xl flex-col gap-2">
            <div class="flex flex-wrap items-center gap-2 font-mono text-xs text-on-surface-dim tabular-nums">
              <span class="text-primary">2026 Chart Psytrance Demo</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(song.bpm)} BPM</span>
              <span aria-hidden="true">·</span>
              <span>F# Phrygian Dominant</span>
              <span aria-hidden="true">·</span>
              <span>
                {totalBars} bars · {synthCount} synths · {channelCount} buses
              </span>
            </div>

            <h2
              class="font-display text-2xl font-bold tracking-tight text-on-surface sm:text-3xl"
              style={{ textWrap: "balance" }}
            >
              {song.name}
            </h2>

            <p class="text-sm leading-relaxed text-on-surface-dim">
              A complete 16-bar mainstage psytrance production built natively in your browser—moving
              from an atmospheric Phrygian intro and filter-swept snare build into a phase-locked
              140 BPM rolling drop and euphoric gate climax. Play any chapter below or follow the
              guided steps to explore every studio tool.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isPsy2026Loaded ? (
              <button
                type="button"
                onClick={onLoadPsy2026}
                class="h-10 rounded-sm border border-outline bg-surface-raised px-4 font-label text-xs font-semibold uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
              >
                Load 2026 Psy Demo
              </button>
            ) : null}
            <button
              type="button"
              onClick={onPlayToggle}
              aria-pressed={isPlaying}
              class={`h-10 rounded-sm border px-5 font-label text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
                isPlaying
                  ? "border-primary bg-surface-raised text-primary hover:bg-primary hover:text-[#0A0B10]"
                  : "border-primary bg-primary text-[#0A0B10] hover:brightness-110"
              }`}
            >
              {isPlaying ? "Stop Showcase" : "Play Full Showcase"}
            </button>
            <button
              type="button"
              onClick={() => onOpenArrange(0)}
              class="h-10 rounded-sm border border-outline bg-surface-raised px-4 font-label text-xs font-semibold uppercase tracking-wider text-on-surface hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
            >
              Open Arrangement
            </button>
          </div>
        </div>

        {/* Interactive 4-Chapter Arrangement Scrubber */}
        {sections.length > 0 ? (
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Song Architecture · Click any chapter to jump &amp; play
              </h3>
              <span class="font-mono text-xs tabular-nums text-on-surface-dim">
                {isPlaying && activeSection
                  ? `Now playing: ${activeSection.name}`
                  : "4 chapters · Bars 1–16"}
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

        {/* Interactive Sound-Design Stem Audition Strip */}
        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
              Audition the 2026 Psytrance Sound Palette
            </h3>
            <span class="font-mono text-xs text-on-surface-dim">
              Live Web Audio synthesis routed through each bus FX rack
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {SOUND_AUDITION_PADS.map((pad) => (
              <button
                key={pad.id}
                type="button"
                aria-label={`Audition ${pad.label} (${pad.detail})`}
                onClick={() =>
                  onAuditionStem({
                    type: pad.type,
                    synthId: pad.synthId,
                    dest: pad.dest,
                    midi: pad.midi,
                  })
                }
                class="flex flex-col gap-1 rounded-sm border border-outline bg-surface px-3.5 py-3 text-left transition-colors hover:border-primary hover:bg-surface-raised active:scale-[0.99]"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-label text-xs font-semibold text-on-surface">{pad.label}</span>
                  <span
                    class="font-mono text-xs uppercase"
                    style={{ color: pad.color }}
                    aria-hidden="true"
                  >
                    Play
                  </span>
                </div>
                <span class="font-mono text-xs text-on-surface-dim">{pad.detail}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Guided Production Instructions + Full Capability Matrix */}
        <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1.45fr_1fr]">
          {/* Left: 6-Step Guided Walkthrough */}
          <div class="flex flex-col gap-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Interactive Studio Guide · Step-by-Step Instructions
              </h3>
              <span class="font-mono text-xs text-on-surface-dim">6 live walkthroughs</span>
            </div>

            <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
              {guidedSteps.map((step) => (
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

          {/* Right: Complete Capability Showcase */}
          <div class="flex flex-col gap-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                Full Platform Capability Showcase
              </h3>
              <span class="font-mono text-xs text-on-surface-dim">BEAST + GridSound</span>
            </div>

            <div class="flex flex-1 flex-col justify-between rounded-sm border border-outline bg-surface">
              <div class="divide-y divide-outline">
                {CAPABILITY_PILLARS.map((cap) => (
                  <div key={cap.title} class="flex flex-col gap-1 p-4">
                    <h4 class="font-label text-xs font-semibold uppercase tracking-wide text-on-surface">
                      {cap.title}
                    </h4>
                    <p class="text-xs leading-relaxed text-on-surface-dim">{cap.description}</p>
                  </div>
                ))}
              </div>

              <div class="border-t border-outline bg-background/60 p-4">
                <h4 class="font-label text-xs font-semibold uppercase tracking-wide text-primary">
                  Quick Studio Controls
                </h4>
                <p class="mt-1 font-mono text-xs leading-relaxed text-on-surface-dim">
                  Click empty timeline bars to paint · Click piano cells to draw or erase notes ·
                  Drag bottom parameter sliders for Gain, Pan, Lowpass &amp; Highpass · Use Undo /
                  Redo anytime · Hit PANIC top-right for instant silence.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
