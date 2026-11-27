import { useEffect, useRef, useState } from "preact/hooks";
import {
  buildPackSamples,
  padsForPack,
  readPackZip,
  releasePackSamples,
  type StoredPack,
} from "../../lib/pack";
import { createLibraryStore, type LibraryStore } from "../../lib/libraryStore";
import type { Studio } from "../studio/useStudio";
import { PackCard } from "./PackCard";

export function LibraryScreen({ studio }: { studio: Studio }) {
  const storeRef = useRef<LibraryStore | null>(null);
  const store = storeRef.current ?? (storeRef.current = createLibraryStore());
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef(new Map<string, string[]>());

  useEffect(() => {
    void store
      .list()
      .then(setPacks)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
    return () => {
      for (const urls of urlsRef.current.values()) releasePackSamples(urls);
      urlsRef.current.clear();
    };
  }, [store]);

  async function importFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const pack = await readPackZip(new Uint8Array(await file.arrayBuffer()));
      await store.save(pack);
      setPacks(await store.list());
      studio.flash(`IMPORTED ${pack.manifest.title || pack.manifest.slug}`);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function generatePads(pack: StoredPack) {
    const { map, urls } = buildPackSamples(pack);
    releasePackSamples(urlsRef.current.get(pack.id) ?? []);
    urlsRef.current.set(pack.id, urls);
    try {
      await studio.engine?.loadSamples(map);
    } catch (reason: unknown) {
      releasePackSamples(urls);
      urlsRef.current.delete(pack.id);
      studio.flash(`SAMPLE LOAD FAILED: ${reason instanceof Error ? reason.message : String(reason)}`);
      return;
    }
    const pads = padsForPack(pack);
    studio.importPads(pads);
    studio.flash(`GENERATED ${pads.length} PADS — OPEN PLAY`);
  }

  async function removePack(pack: StoredPack) {
    releasePackSamples(urlsRef.current.get(pack.id) ?? []);
    urlsRef.current.delete(pack.id);
    await store.remove(pack.id);
    setPacks(await store.list());
    studio.flash(`REMOVED ${pack.manifest.title || pack.manifest.slug}`);
  }

  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
      <div class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 class="font-display text-display font-bold tracking-tight text-on-surface">LIBRARY</h1>
          <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
            {packs.length} IMPORTED PACKS • OFFLINE {store.kind === "indexeddb" ? "INDEXEDDB" : "MEMORY"}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          class="h-12 rounded-sm bg-primary px-5 font-label text-label font-bold uppercase tracking-wider text-background disabled:opacity-50"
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

      {error ? (
        <p class="rounded-sm border border-danger/50 bg-danger/10 px-3 py-2 font-code text-[12px] text-danger">
          {error}
        </p>
      ) : null}

      <section class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {packs.length === 0 ? (
          <div class="flex flex-1 items-center justify-center rounded-md border border-dashed border-outline bg-surface/50 p-8 text-center">
            <p class="font-label text-[12px] uppercase leading-6 tracking-wider text-on-surface-dim">
              NO PACKS IMPORTED
              <br />
              DROP A .BEASTPACK.ZIP PRODUCED BY BEAST-MCP
            </p>
          </div>
        ) : (
          packs.map((pack) => (
            <PackCard
              key={pack.id}
              pack={pack}
              onGenerate={(item) => void generatePads(item)}
              onRemove={(item) => void removePack(item)}
            />
          ))
        )}
      </section>

      <p class="shrink-0 font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
        PACK SAMPLES REGISTER WITH STRUDEL FROM LOCAL OBJECT URLS — NO CDN, NO NETWORK.
      </p>
    </main>
  );
}
