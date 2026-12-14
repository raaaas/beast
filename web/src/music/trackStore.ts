import type { RealMusicTrackMeta } from "./realMusic";

const DB_NAME = "beast.realmusic.v1";
const STORE = "tracks";

export interface StoredRealTrack {
  meta: RealMusicTrackMeta;
  audioBytes: ArrayBuffer;
}

function hasIdb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

interface RawRow {
  id: string;
  meta: RealMusicTrackMeta;
  audioBytes: ArrayBuffer;
}

export async function saveRealTrack(meta: RealMusicTrackMeta, audioBytes: ArrayBuffer): Promise<void> {
  if (!hasIdb()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: meta.id, meta, audioBytes } satisfies RawRow);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed saving track"));
      tx.onabort = () => reject(tx.error ?? new Error("Aborted saving track"));
    });
  } catch (err) {
    console.warn("[real-music] indexedDB save skipped", err);
  } finally {
    db?.close();
  }
}

export async function listStoredRealTracks(): Promise<StoredRealTrack[]> {
  if (!hasIdb()) return [];
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const rows = await new Promise<RawRow[]>((resolve, reject) => {
      const tx = db!.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      tx.oncomplete = () => resolve(Array.isArray(req.result) ? (req.result as RawRow[]) : []);
      tx.onerror = () => reject(tx.error ?? new Error("Failed reading tracks"));
    });
    return rows
      .map((r) => ({ meta: r.meta, audioBytes: r.audioBytes }))
      .sort((a, b) => b.meta.createdAt - a.meta.createdAt);
  } catch (err) {
    console.warn("[real-music] indexedDB load skipped", err);
    return [];
  } finally {
    db?.close();
  }
}

export async function deleteStoredRealTrack(id: string): Promise<void> {
  if (!hasIdb()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed deleting track"));
    });
  } catch (err) {
    console.warn("[real-music] indexedDB delete skipped", err);
  } finally {
    db?.close();
  }
}
