import { useEffect, useRef, useState } from "preact/hooks";
import {
  buildPackSamples,
  padsForPack,
  readPackZip,
  releasePackSamples,
  type StoredPack,
} from "../../lib/pack";
import { formatAdded } from "../../lib/placement";
import { createLibraryStore, type LibraryStore } from "../../lib/libraryStore";
import type { Studio } from "../studio/useStudio";
import { PackCard } from "./PackCard";
import { PatternCollectionCard } from "./PatternCollectionCard";

// Generated sample URLs must outlive the Library screen: pads use them on PLAY.
// They are released when the pack is removed or regenerated.
const sampleUrls = new Map<string, string[]>();

export function LibraryScreen({ studio, onOpenCode }: { studio: Studio; onOpenCode: () => void }) {
  const storeRef = useRef<LibraryStore | null>(null);
  const store = storeRef.current ?? (storeRef.current = createLibraryStore());
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  async function generatePads(pack: StoredPack) {
    const pads = padsForPack(pack);
    const names = [...new Set(pads.map((pad) => pad.sampleRef ?? pad.id))];
    releasePackSamples(sampleUrls.get(pack.id) ?? []);
    sampleUrls.delete(pack.id);
    try {
      const { map, urls } = await buildPackSamples(pack, names);
      sampleUrls.set(pack.id, urls);
      await studio.engine?.loadSamples(map);
    } catch (reason: unknown) {
      releasePackSamples(sampleUrls.get(pack.id) ?? []);
      sampleUrls.delete(pack.id);
      studio.flash(`SAMPLE LOAD FAILED: ${reason instanceof Error ? reason.message : String(reason)}`);
      return;
    }
    const placed = studio.importPads(pads);
    studio.flash(formatAdded(placed));
  }

  async function removePack(pack: StoredPack) {
    releasePackSamples(sampleUrls.get(pack.id) ?? []);
    sampleUrls.delete(pack.id);
    await store.remove(pack.id);
    setPacks(await store.list());
    studio.flash(`REMOVED ${pack.manifest.title || pack.manifest.slug}`);
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4">
      <div class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 class="font-display text-display font-bold tracking-tight text-on-surface">LIBRARY</h1>
          <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
            CODE MUSIC • OFFLINE {store.kind === "indexeddb" ? "INDEXEDDB" : "MEMORY"}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          title="for future MCP stem packs — code packs coming"
          class="h-9 rounded-sm border border-outline/60 bg-transparent px-3 font-label text-[12px] uppercase tracking-wider text-on-surface-dim hover:text-on-surface disabled:opacity-50"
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

      <PatternCollectionCard onOpenCode={onOpenCode} />

      {error ? (
        <p class="rounded-sm border border-danger/50 bg-danger/10 px-3 py-2 font-code text-[12px] text-danger">
          {error}
        </p>
      ) : null}

      {packs.length === 0 ? (
        <div class="flex min-h-[96px] flex-1 items-center justify-center rounded-md border border-dashed border-outline bg-surface/50 p-6 text-center">
          <p class="font-label text-[12px] uppercase leading-6 tracking-wider text-on-surface-dim">
            PATTERNS ARE THE INSTRUMENT — OPEN CODE TO BROWSE 113 PATTERNS.
          </p>
        </div>
      ) : (
        <section aria-label="Imported packs" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          <h2 class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
            IMPORTED PACKS (FUTURE MCP STEMS)
          </h2>
          {packs.map((pack) => (
            <PackCard
              key={pack.id}
              pack={pack}
              busy={busy}
              onGenerate={(item) => void generatePads(item)}
              onRemove={(item) => void removePack(item)}
            />
          ))}
        </section>
      )}

      <p class="shrink-0 font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
        CODE PADS FIRST. IMPORTED PACKS ARE SECONDARY, FOR FUTURE MCP STEM PACKS.
      </p>
    </main>
  );
}
