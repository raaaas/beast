import { useEffect, useRef, useState } from "preact/hooks";
import type { BundledPack } from "../../lib/bundledPacks.gen";
import {
  buildPackSamples,
  padForSample,
  padsForPack,
  readPackSample,
  readPackZip,
  releasePackSamples,
  type PackSample,
  type StoredPack,
} from "../../lib/pack";
import { formatAdded, formatAddedOne } from "../../lib/placement";
import { createLibraryStore, type LibraryStore } from "../../lib/libraryStore";
import type { Studio } from "../studio/useStudio";
import { BundledPacks } from "./BundledPacks";
import { PackCard } from "./PackCard";
import { usePreviewPlayer } from "./usePreviewPlayer";

// Object URLs must outlive the Library screen: pads use them on PLAY. They are
// released when the pack is removed or its samples are regenerated.
const sampleUrls = new Map<string, Map<string, string>>();

function releasePack(packId: string): void {
  const cached = sampleUrls.get(packId);
  if (!cached) return;
  releasePackSamples([...cached.values()]);
  sampleUrls.delete(packId);
}

export function LibraryScreen({ studio }: { studio: Studio }) {
  const storeRef = useRef<LibraryStore | null>(null);
  const store = storeRef.current ?? (storeRef.current = createLibraryStore());
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = usePreviewPlayer();

  useEffect(() => {
    void store
      .list()
      .then(setPacks)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, [store]);

  async function importBytes(bytes: Uint8Array) {
    const pack = await readPackZip(bytes);
    await store.save(pack);
    setPacks(await store.list());
    studio.flash(`IMPORTED ${pack.manifest.title || pack.manifest.slug}`);
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await importBytes(new Uint8Array(await file.arrayBuffer()));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function importBundled(pack: BundledPack) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}packs/${pack.file}`);
      if (!response.ok) throw new Error(`${pack.file} fetch failed: HTTP ${response.status}`);
      await importBytes(new Uint8Array(await response.arrayBuffer()));
    } catch (reason: unknown) {
      console.error("[BEAST] bundled pack import failed", reason);
      setError(reason instanceof Error ? reason.message : String(reason));
      studio.flash(`IMPORT FAILED — ${pack.title.toUpperCase()}`);
    } finally {
      setBusy(false);
    }
  }

  async function registerSamples(pack: StoredPack, names: readonly string[]): Promise<void> {
    const { map } = await buildPackSamples(pack, names);
    const cache = sampleUrls.get(pack.id) ?? new Map<string, string>();
    for (const [name, list] of Object.entries(map)) {
      const url = list[0];
      if (url) cache.set(name, url);
    }
    sampleUrls.set(pack.id, cache);
    await studio.engine?.loadSamples(map);
  }

  async function ensureSample(pack: StoredPack, name: string): Promise<void> {
    if (sampleUrls.get(pack.id)?.has(name)) return;
    await registerSamples(pack, [name]);
  }

  async function generatePads(pack: StoredPack) {
    const pads = padsForPack(pack);
    const names = [...new Set(pads.map((pad) => pad.sampleRef ?? pad.id))];
    releasePack(pack.id);
    try {
      await registerSamples(pack, names);
    } catch (reason: unknown) {
      releasePack(pack.id);
      studio.flash(`SAMPLE LOAD FAILED: ${reason instanceof Error ? reason.message : String(reason)}`);
      return;
    }
    const placed = studio.importPads(pads);
    studio.flash(formatAdded(placed));
  }

  async function addSample(pack: StoredPack, sample: PackSample) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await ensureSample(pack, sample.name);
      const placed = studio.importPads([padForSample(pack, sample)]);
      studio.flash(formatAddedOne(placed[0], sample.name));
    } catch (reason: unknown) {
      console.error("[BEAST] add sample failed", reason);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function previewSample(pack: StoredPack, sample: PackSample) {
    const ok = await preview.play(`${pack.id}:${sample.name}`, async () => {
      const { data } = await readPackSample(pack, sample.name);
      return data;
    });
    if (!ok) studio.flash("PREVIEW FAILED — SEE CONSOLE");
  }

  async function removePack(pack: StoredPack) {
    releasePack(pack.id);
    await store.remove(pack.id);
    setPacks(await store.list());
    studio.flash(`REMOVED ${pack.manifest.title || pack.manifest.slug}`);
  }

  const importedSlugs = new Set(packs.map((pack) => pack.manifest.slug));

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
      <div class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 class="font-display text-display font-bold tracking-tight text-on-surface">LIBRARY</h1>
          <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
            {packs.length} IMPORTED PACKS • {sampleUrls.size} SAMPLE SETS • OFFLINE {store.kind === "indexeddb" ? "INDEXEDDB" : "MEMORY"}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          class="h-12 rounded-sm border border-outline bg-surface-raised px-5 font-label text-label font-bold uppercase tracking-wider text-on-surface disabled:opacity-50"
          onClick={() => fileRef.current?.click()}
        >
          {busy ? "IMPORTING…" : "IMPORT PACK"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".zip,.beastpack.zip,application/zip"
          class="hidden"
          aria-label="Import beastpack"
          onChange={(event) => void importFile(event.currentTarget.files?.[0])}
        />
      </div>

      <BundledPacks importedSlugs={importedSlugs} busy={busy} onImport={(pack) => void importBundled(pack)} />

      {error ? (
        <p class="rounded-sm border border-danger/50 bg-danger/10 px-3 py-2 font-code text-[12px] text-danger">
          {error}
        </p>
      ) : null}

      {preview.error ? (
        <p class="rounded-sm border border-danger/50 bg-danger/10 px-3 py-2 font-code text-[12px] text-danger">
          PREVIEW: {preview.error}
        </p>
      ) : null}

      <section class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {packs.length === 0 ? (
          <div class="flex flex-1 items-center justify-center rounded-md border border-dashed border-outline bg-surface/50 p-8 text-center">
            <p class="font-label text-[12px] uppercase leading-6 tracking-wider text-on-surface-dim">
              NO PACKS IMPORTED
              <br />
              IMPORT A BUNDLED PACK ABOVE, OR DROP A .BEASTPACK.ZIP PRODUCED BY BEAST-MCP
            </p>
          </div>
        ) : (
          packs.map((pack) => (
            <PackCard
              key={pack.id}
              pack={pack}
              busy={busy}
              playing={preview.playing}
              onGenerate={(item) => void generatePads(item)}
              onRemove={(item) => void removePack(item)}
              onPreview={(sample) => void previewSample(pack, sample)}
              onAdd={(sample) => void addSample(pack, sample)}
            />
          ))
        )}
      </section>

      <p class="shrink-0 font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
        A WAV IS INFLATED ONLY WHEN PREVIEWED OR PLACED — LOOP URLS STAY LOCAL, NO CDN, NO NETWORK.
      </p>
    </main>
  );
}

