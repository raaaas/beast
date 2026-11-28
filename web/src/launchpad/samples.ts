// LAUNCHPAD user-sample persistence — a tiny raw-indexedDB wrapper. User
// imports survive reloads: the engine encodes buffers to WAV, we store the
// bytes, and on init the engine decodes them back into the library.
// Every failure (no IDB, private mode, quota, corrupt record) is swallowed
// with console.warn — persistence must never break the UI.

const DB_NAME = "beast.launchpad";
const STORE = "samples";

/** One row in the "samples" store (key = id). */
export interface PersistedSample {
  id: string;
  name: string;
  /** WAV bytes */
  blob: ArrayBuffer;
  duration: number;
  createdAt: number;
}

function hasIdb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | null,
): Promise<T | null> {
  if (!hasIdb()) return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db!.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const req = fn(store);
      tx.oncomplete = () => resolve(req ? req.result : (null as T | null));
      tx.onerror = () => reject(tx.error ?? new Error("indexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("indexedDB transaction aborted"));
    });
  } catch (err) {
    console.warn("[launchpad] samples db unavailable", err);
    return null;
  } finally {
    db?.close();
  }
}

/** Save a user sample's WAV bytes (best-effort; resolves even on failure). */
export async function persistUserSample(
  id: string,
  arrayBuffer: ArrayBuffer,
  meta?: { name?: string; duration?: number },
): Promise<void> {
  const record: PersistedSample = {
    id,
    name: meta?.name ?? "USER SOUND",
    blob: arrayBuffer,
    duration: meta?.duration ?? 0,
    createdAt: Date.now(),
  };
  await withStore("readwrite", (store) => store.put(record));
}

/** Remove a persisted sample (best-effort). */
export async function removePersistedSample(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
}

/** All persisted user samples; [] when the db is missing or empty. */
export async function listPersistedSamples(): Promise<PersistedSample[]> {
  const out = await withStore<PersistedSample[]>("readonly", (store) => store.getAll());
  return Array.isArray(out) ? out : [];
}

/** Clear every persisted sample (panic / tests). */
export async function clearPersistedSamples(): Promise<void> {
  await withStore("readwrite", (store) => store.clear());
}

// ---------- WAV encoding (so decodeAudioData can round-trip raw buffers) ----

/** Encode an AudioBuffer as a 16-bit PCM WAV file, mono or stereo. */
export function encodeWav(buffer: AudioBuffer): ArrayBuffer {
  const channels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const len = buffer.length;
  const sr = buffer.sampleRate;
  const bytes = new ArrayBuffer(44 + len * channels * 2);
  const view = new DataView(bytes);
  const str = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  view.setUint32(4, 36 + len * channels * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * channels * 2, true); // byte rate
  view.setUint16(32, channels * 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  str(36, "data");
  view.setUint32(40, len * channels * 2, true);
  const data: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) data.push(buffer.getChannelData(ch));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const s = Math.max(-1, Math.min(1, data[ch]![i] ?? 0));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return bytes;
}
