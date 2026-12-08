import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { CATEGORIES, getLibrary, resolveBuffer } from "../../launchpad/library";
import { loadLayout, saveLayout } from "../../launchpad/store";
import type { LPCategory, LPGenre, LPPad, LPSampleDef } from "../../launchpad/types";

const GENRES: { id: LPGenre | "all"; label: string }[] = [
  { id: "all", label: "All Styles" },
  { id: "techno", label: "Techno" },
  { id: "psytrance", label: "Psytrance" },
  { id: "psycho", label: "Dark Psy" },
  { id: "acid", label: "Acid 303" },
];

const GENRE_LABELS: Record<LPGenre, string> = {
  techno: "Techno",
  psytrance: "Psytrance",
  psycho: "Dark Psy",
  acid: "Acid 303",
};

function WaveformBar({ sample, ready }: { sample: LPSampleDef; ready: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const buf = ready ? resolveBuffer(sample) : null;
    const bars = 40;
    const barW = Math.max(2, Math.floor(w / bars) - 1);

    ctx.fillStyle = sample.color;
    if (buf && buf.length > 0) {
      const data = buf.getChannelData(0);
      const step = Math.max(1, Math.floor(data.length / bars));
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        const start = i * step;
        const end = Math.min(data.length, start + step);
        for (let j = start; j < end; j += Math.max(1, Math.floor(step / 32))) {
          const v = Math.abs(data[j] ?? 0);
          if (v > peak) peak = v;
        }
        const bh = Math.max(3, Math.round(Math.min(1, peak) * (h - 6)));
        ctx.globalAlpha = 0.4 + Math.min(0.6, peak * 0.7);
        ctx.fillRect(i * (barW + 1), Math.floor((h - bh) / 2), barW, bh);
      }
    } else {
      // Deterministic procedural preview envelope before audio context starts
      let hash = 0;
      for (let i = 0; i < sample.id.length; i++) hash = (hash * 31 + sample.id.charCodeAt(i)) | 0;
      for (let i = 0; i < bars; i++) {
        const t = i / bars;
        const isLoop = sample.category === "loops";
        const env = isLoop
          ? 0.45 + 0.55 * Math.abs(Math.sin(t * Math.PI * 8))
          : sample.category === "fx" && sample.id === "fxSweepUp"
            ? Math.pow(t, 1.5)
            : Math.exp(-t * (sample.category === "hats" ? 5 : 2.6));
        const jitter = 0.65 + 0.35 * Math.abs(Math.sin(hash * 0.13 + i * 1.7));
        const amp = Math.min(1, env * jitter);
        const bh = Math.max(3, Math.round(amp * (h - 6)));
        ctx.globalAlpha = 0.35 + amp * 0.55;
        ctx.fillRect(i * (barW + 1), Math.floor((h - bh) / 2), barW, bh);
      }
    }
    ctx.globalAlpha = 1;
  }, [sample, ready]);

  return <canvas ref={canvasRef} width={160} height={34} class="h-[34px] w-full rounded-sm bg-background/80" />;
}

export function LibraryScreen({
  onAssignToast,
}: {
  onAssignToast?: (msg: string) => void;
}) {
  const [genre, setGenre] = useState<LPGenre | "all">("all");
  const [category, setCategory] = useState<LPCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [audioReady, setAudioReady] = useState(() => getLaunchpadEngine().isReady());
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [assigningSample, setAssigningSample] = useState<LPSampleDef | null>(null);
  const [pads, setPads] = useState<LPPad[]>(() => loadLayout().pads);
  const [userVersion, setUserVersion] = useState(0);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const allSamples = useMemo(() => {
    void userVersion;
    return getLibrary();
  }, [userVersion, audioReady]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSamples.filter((sample) => {
      if (category !== "all" && sample.category !== category) return false;
      if (genre !== "all" && sample.category !== "user" && sample.genre !== genre) return false;
      if (q) {
        const hay = `${sample.name} ${sample.description ?? ""} ${sample.category} ${sample.genre ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allSamples, category, genre, search]);

  async function ensureEngineReady() {
    const engine = getLaunchpadEngine();
    if (!engine.isReady()) {
      await engine.init();
    }
    await engine.resume();
    setAudioReady(true);
    return engine;
  }

  async function auditionSample(sample: LPSampleDef) {
    const engine = await ensureEngineReady();
    engine.preview(sample, 0.82);
    setPlayingId(sample.id);
    window.setTimeout(() => {
      setPlayingId((cur) => (cur === sample.id ? null : cur));
    }, Math.min(1800, Math.max(240, Math.round((sample.duration || 0.5) * 1000))));
  }

  function assignToPad(sample: LPSampleDef, padIndex: number) {
    const layout = loadLayout();
    const target = layout.pads[padIndex];
    if (!target) return;
    const isLoop = sample.category === "loops";
    const updatedPad: LPPad = {
      ...target,
      sampleId: sample.id,
      label: sample.name.slice(0, 10).toUpperCase(),
      color: sample.color,
      mode: isLoop ? "loop" : "oneshot",
      quantize: isLoop ? "bar" : "off",
    };
    const nextPads = layout.pads.slice();
    nextPads[padIndex] = updatedPad;
    saveLayout({ ...layout, pads: nextPads });
    setPads(nextPads);
    setAssigningSample(null);
    onAssignToast?.(`ASSIGNED ${sample.name} TO PAD ${padIndex + 1}`);
  }

  async function handleImport(files: FileList | null) {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      const engine = await ensureEngineReady();
      const ctx = new AudioContext();
      let ok = 0;
      try {
        for (const file of Array.from(files)) {
          try {
            const buf = await ctx.decodeAudioData(await file.arrayBuffer());
            engine.registerUserSample(file.name.replace(/\.[^.]+$/, ""), buf);
            ok++;
          } catch {
            // skip unreadable audio
          }
        }
      } finally {
        void ctx.close();
      }
      setUserVersion((v) => v + 1);
      onAssignToast?.(ok > 0 ? `IMPORTED ${ok} AUDIO FILE${ok === 1 ? "" : "S"}` : "NO VALID AUDIO FILES FOUND");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-outline pb-3">
        <div>
          <h1 class="font-display text-display font-bold tracking-tight text-on-surface">Club Sound Library</h1>
          <p class="mt-0.5 text-sm text-on-surface-dim">
            {filtered.length} studio-rendered sounds · Stereo 44.1 kHz Techno, Psytrance, Dark Psy & Acid 303
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            aria-label="Search club sounds"
            placeholder="Search rumble, 303, psy, laser..."
            class="h-10 w-56 rounded-sm border border-outline bg-surface-raised px-3 text-sm text-on-surface placeholder:text-on-surface-dim outline-none focus:border-primary"
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="audio/*"
            class="hidden"
            onChange={(e) => void handleImport(e.currentTarget.files)}
          />
          <button
            type="button"
            disabled={importing}
            class="h-10 rounded-sm bg-primary px-4 font-label text-[12px] font-semibold uppercase tracking-wider text-background transition-transform active:scale-[0.98] disabled:opacity-50"
            onClick={() => fileRef.current?.click()}
          >
            {importing ? "Importing…" : "+ Import Audio"}
          </button>
        </div>
      </div>

      {/* Genre + Category filters */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1 rounded-sm border border-outline bg-surface p-1" role="tablist" aria-label="Genre filter">
          {GENRES.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={genre === g.id}
              class={`h-8 whitespace-nowrap rounded-sm px-3 text-xs font-medium transition-colors ${
                genre === g.id ? "bg-primary font-semibold text-background" : "text-on-surface-dim hover:text-on-surface"
              }`}
              onClick={() => setGenre(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div class="flex flex-wrap items-center gap-1" role="tablist" aria-label="Category filter">
          <button
            type="button"
            role="tab"
            aria-selected={category === "all"}
            class={`h-8 whitespace-nowrap rounded-sm border px-2.5 font-label text-[11px] uppercase ${
              category === "all"
                ? "border-primary bg-primary/15 text-primary"
                : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
            }`}
            onClick={() => setCategory("all")}
          >
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              class={`h-8 whitespace-nowrap rounded-sm border px-2.5 font-label text-[11px] uppercase ${
                category === c.id
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
              }`}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={category === "user"}
            class={`h-8 whitespace-nowrap rounded-sm border px-2.5 font-label text-[11px] uppercase ${
              category === "user"
                ? "border-primary bg-primary/15 text-primary"
                : "border-outline bg-surface text-on-surface-dim hover:text-on-surface"
            }`}
            onClick={() => setCategory("user")}
          >
            My Sounds
          </button>
        </div>
      </div>

      {/* Sound Grid */}
      <div class="grid min-h-0 flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((sample) => {
          const active = playingId === sample.id;
          return (
            <article
              key={sample.id}
              class={`flex flex-col justify-between gap-2 rounded-md border bg-surface p-3 transition-colors ${
                active ? "border-primary" : "border-outline hover:border-on-surface-dim"
              }`}
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <h2 class="truncate font-label text-[13px] font-semibold uppercase tracking-wide text-on-surface">
                    {sample.name}
                  </h2>
                  <p class="mt-0.5 text-xs text-on-surface-dim">
                    {sample.genre ? GENRE_LABELS[sample.genre] : "User Audio"} · {sample.category.toUpperCase()} ·{" "}
                    <span class="font-code tabular-nums">{sample.duration.toFixed(2)}s</span>
                  </p>
                </div>
                <span
                  class="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={`background:${sample.color}`}
                  aria-hidden="true"
                />
              </div>

              <WaveformBar sample={sample} ready={audioReady} />

              {sample.description ? (
                <p class="line-clamp-2 text-xs leading-relaxed text-on-surface-dim">{sample.description}</p>
              ) : null}

              <div class="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  class={`h-9 flex-1 rounded-sm font-label text-[11px] font-semibold uppercase tracking-wider transition-transform active:scale-[0.98] ${
                    active
                      ? "bg-primary text-background"
                      : "border border-outline bg-surface-raised text-on-surface hover:border-primary hover:text-primary"
                  }`}
                  onClick={() => void auditionSample(sample)}
                >
                  {active ? "Playing" : "Audition"}
                </button>
                <button
                  type="button"
                  class="h-9 rounded-sm border border-outline bg-surface-raised px-3 font-label text-[11px] uppercase tracking-wider text-on-surface-dim hover:border-primary hover:text-on-surface"
                  onClick={() => setAssigningSample(sample)}
                >
                  To Pad
                </button>
              </div>
            </article>
          );
        })}

        {filtered.length === 0 ? (
          <div class="col-span-full flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-outline bg-surface/60 py-14 text-center">
            <p class="text-sm text-on-surface-dim">
              {category === "user"
                ? "No imported audio samples yet. Import WAV, MP3, OGG, or M4A files from your device."
                : "No sounds match that filter."}
            </p>
            {category === "user" ? (
              <button
                type="button"
                class="h-10 rounded-sm bg-primary px-4 font-label text-[12px] font-semibold uppercase text-background"
                onClick={() => fileRef.current?.click()}
              >
                Import Audio Files
              </button>
            ) : (
              <button
                type="button"
                class="h-9 rounded-sm border border-outline bg-surface-raised px-4 text-xs text-on-surface"
                onClick={() => {
                  setGenre("all");
                  setCategory("all");
                  setSearch("");
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Assign to Launchpad Pad modal */}
      {assigningSample ? (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Assign ${assigningSample.name} to Launchpad pad`}
          onClick={() => setAssigningSample(null)}
        >
          <div
            class="flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 rounded-md border border-outline bg-surface p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="flex items-center justify-between border-b border-outline pb-2">
              <div>
                <h2 class="font-display text-lg font-bold text-on-surface">
                  Assign "{assigningSample.name}" to Launchpad Pad
                </h2>
                <p class="text-xs text-on-surface-dim">Tap any of the 64 pads to assign immediately.</p>
              </div>
              <button
                type="button"
                aria-label="Close pad picker"
                class="h-9 w-9 rounded-sm border border-outline bg-surface-raised text-on-surface"
                onClick={() => setAssigningSample(null)}
              >
                ✕
              </button>
            </div>
            <div class="grid grid-cols-8 gap-1.5 overflow-y-auto">
              {pads.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  class="flex h-12 flex-col items-center justify-center rounded-sm border border-outline bg-surface-raised p-1 text-center transition-colors hover:border-primary"
                  style={p.sampleId ? `border-bottom: 2px solid ${p.color}` : undefined}
                  onClick={() => assignToPad(assigningSample, p.index)}
                >
                  <span class="font-code text-[10px] text-on-surface-dim">{p.index + 1}</span>
                  <span class="w-full truncate font-label text-[10px] uppercase text-on-surface">
                    {p.label || "EMPTY"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
