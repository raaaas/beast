export type LyriaModelId = "lyria-3-clip-preview" | "lyria-3-pro-preview";

export interface RealMusicPreset {
  id: string;
  title: string;
  genre: string;
  bpm: number;
  instrumental: boolean;
  summary: string;
  prompt: string;
  accentColor: string;
}

export interface RealMusicRequest {
  prompt: string;
  title?: string;
  genre?: string;
  bpm?: number;
  model: LyriaModelId;
  instrumental: boolean;
  lyrics?: string;
}

export interface RealMusicTrackMeta {
  id: string;
  title: string;
  prompt: string;
  genre: string;
  bpm: number | null;
  model: LyriaModelId | "upload";
  instrumental: boolean;
  mimeType: string;
  sizeBytes: number;
  durationSec: number | null;
  lyrics: string;
  audioUrl: string;
  createdAt: number;
  peaks?: number[];
}

export const REAL_MUSIC_PRESETS: readonly RealMusicPreset[] = [
  {
    id: "solar-horizon-psy",
    title: "Solar Horizon — Mainstage Psytrance",
    genre: "Modern Psytrance",
    bpm: 140,
    instrumental: true,
    accentColor: "#b6ff3b",
    summary: "Studio-mastered 140 BPM festival psytrance with punchy analog sub-bass, crisp acoustic percussion, lush stereo atmospheres, and soaring melodic leads.",
    prompt:
      "Modern festival mainstage psytrance track at 140 BPM in F# Phrygian Dominant. Studio-mastered club production with deep punchy kick drum, tight rolling analog sub-bass, crisp hi-hats and organic shakers, wide evolving ethereal synthesizer pads, resonant analog acid sweeps, and a euphoric melodic hook. Clean commercial mastering, wide stereo imaging, rich low-end warmth.",
  },
  {
    id: "berlin-melodic-techno",
    title: "Midnight Vault — Melodic Techno",
    genre: "Melodic Techno",
    bpm: 132,
    instrumental: true,
    accentColor: "#22e4ff",
    summary: "Deep warehouse club techno with dark rumbling low-end, emotive analog poly-synth chords, crisp 909 percussion, and cavernous studio reverb.",
    prompt:
      "Peak-time Berlin melodic techno track at 132 BPM in C minor. Professional club master with deep punchy sub-bass kick, dark cavernous warehouse reverb, warm analog Moog bassline, shimmering detuned polyphonic synth arpeggio, crisp offbeat hi-hats, and emotional cinematic chord swells. High-fidelity commercial electronic production.",
  },
  {
    id: "midnight-velvet-soul",
    title: "Midnight Velvet — Neo-Soul & Jazz",
    genre: "Neo-Soul / Jazz",
    bpm: 92,
    instrumental: false,
    accentColor: "#ffb020",
    summary: "Warm live-band neo-soul groove with Fender Rhodes electric piano, deep pocket bass guitar, live acoustic drums, and smooth soulful vocals.",
    prompt:
      "Lush studio-recorded neo-soul and modern jazz-R&B track at 92 BPM in Eb major. Warm Fender Rhodes electric piano chords, deep pocket electric bass guitar, crisp live acoustic drum kit with subtle vinyl warmth, clean jazz guitar fills, and smooth emotive soulful vocals. Intimate analog studio mix with rich natural room tone.",
  },
  {
    id: "coastal-drive-pop",
    title: "Golden Hour — Modern Indie Synth-Pop",
    genre: "Indie Pop",
    bpm: 118,
    instrumental: false,
    accentColor: "#ff2e9a",
    summary: "Radio-ready indie synth-pop anthem with tight live drums, shimmering chorused electric guitars, warm analog pads, and catchy vocal melody.",
    prompt:
      "Radio-ready modern indie synth-pop song at 118 BPM in A major. Driving punchy acoustic and electronic hybrid drums, warm analog synth bass, shimmering chorus-drenched electric guitars, lush Juno pad textures, and uplifting contemporary lead vocals with tight backing harmonies. Crisp commercial pop mastering.",
  },
  {
    id: "afro-horizon-house",
    title: "Solstice — Organic Afro-House",
    genre: "Afro-House",
    bpm: 122,
    instrumental: true,
    accentColor: "#f97316",
    summary: "Sun-drenched organic house with live hand percussion, congas, warm deep bass, marimba motifs, and atmospheric guitar textures.",
    prompt:
      "Sun-drenched organic Afro-house dance track at 122 BPM in D minor. Deep warm house kick and sub-bass, rich live acoustic hand percussion with congas, shakers, and bongos, melodic wooden marimba and plucked acoustic guitar hooks, lush atmospheric synth pads. Polished Ibiza sunset club mix.",
  },
  {
    id: "obsidian-cinema-score",
    title: "Obsidian Horizon — Cinematic Score",
    genre: "Cinematic Orchestral",
    bpm: 108,
    instrumental: true,
    accentColor: "#9b6bff",
    summary: "Widescreen film score featuring live cello solo, full symphonic string ensemble, deep brass swells, and thunderous cinematic drums.",
    prompt:
      "Epic modern cinematic orchestral film score at 108 BPM in D minor. Expressive solo cello opening into a sweeping live symphonic string orchestra, deep warm French horn and brass swells, subtle analog pulse, and powerful cinematic taiko percussion building to an emotional climax. Concert hall acoustic recording.",
  },
];

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

export function validateMusicRequest(input: Partial<RealMusicRequest>): ValidationResult {
  const prompt = (input.prompt ?? "").trim();
  if (!prompt) {
    return { ok: false, error: "Describe the real music track you want to generate (or pick a studio preset)." };
  }
  if (prompt.length < 6) {
    return { ok: false, error: "Enter at least a few words describing the style, instruments, or mood." };
  }
  if (prompt.length > 2000) {
    return { ok: false, error: "Prompt must be 2,000 characters or fewer." };
  }
  if (input.model && input.model !== "lyria-3-clip-preview" && input.model !== "lyria-3-pro-preview") {
    return { ok: false, error: "Unsupported music generation model." };
  }
  if (input.bpm !== undefined && input.bpm !== null) {
    if (!Number.isFinite(input.bpm) || input.bpm < 50 || input.bpm > 200) {
      return { ok: false, error: "BPM must be between 50 and 200." };
    }
  }
  return { ok: true };
}

export function buildLyriaPrompt(input: RealMusicRequest): string {
  const basePrompt = input.prompt.trim();
  const durationDirective =
    input.model === "lyria-3-pro-preview"
      ? "Generate a full-length, studio-mastered commercial song with clear musical progression (intro, build, main section, and climax)."
      : "Generate a studio-mastered 30-second high-fidelity musical track.";

  const metaParts: string[] = [];
  if (input.genre?.trim()) metaParts.push(`Genre: ${input.genre.trim()}`);
  if (input.bpm && Number.isFinite(input.bpm)) metaParts.push(`Tempo: ${Math.round(input.bpm)} BPM`);
  metaParts.push(
    input.instrumental
      ? "Arrangement: Instrumental only (no vocals, no spoken words)."
      : "Arrangement: Full studio production with expressive, natural lead vocals.",
  );

  const productionQuality =
    "Production quality: Real-world commercial studio recording with authentic instruments, deep punchy dynamics, realistic stereo space, and modern mastering. Do not produce lo-fi chiptune or 8-bit video game beeps unless explicitly requested.";

  const sections = [durationDirective, basePrompt, metaParts.join(" | "), productionQuality];

  if (!input.instrumental && input.lyrics?.trim()) {
    sections.push(`Lyrics to sing:\n${input.lyrics.trim().slice(0, 1200)}`);
  }

  return sections.join("\n\n");
}

export function formatTimeSec(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return "0:00";
  }
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function computeWaveformPeaks(samples: Float32Array, bars = 96): number[] {
  const count = Math.max(8, Math.min(256, Math.floor(bars)));
  if (samples.length === 0) return Array<number>(count).fill(0.08);
  const blockSize = Math.max(1, Math.floor(samples.length / count));
  const raw: number[] = [];
  let maxPeak = 0.0001;

  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 128));
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(samples[j] ?? 0);
      if (v > peak) peak = v;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return raw.map((p) => Number(Math.max(0.06, Math.min(1, p / maxPeak)).toFixed(3)));
}

export function slugifyFilename(title: string, mimeType: string): string {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "beast-studio-track";
  const lower = mimeType.toLowerCase();
  const ext = lower.includes("wav") ? "wav" : lower.includes("ogg") ? "ogg" : "mp3";
  return `${base}.${ext}`;
}
