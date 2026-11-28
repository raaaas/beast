import type { StoredPack } from "./pack";

export interface LibraryStore {
  readonly kind: "indexeddb" | "memory";
  save(pack: StoredPack): Promise<void>;
  list(): Promise<StoredPack[]>;
  remove(id: string): Promise<void>;
}

function clone(pack: StoredPack): StoredPack {
  return {
    ...pack,
    manifest: structuredClone(pack.manifest),
    pads: structuredClone(pack.pads),
    // Blob.slice does not copy the underlying ZIP bytes.
    zip: pack.zip.slice(0, pack.zip.size, pack.zip.type),
    files: pack.files.map((file) => ({ ...file })),
  };
}

export class MemoryLibraryStore implements LibraryStore {
  readonly kind = "memory" as const;
  private packs = new Map<string, StoredPack>();

  async save(pack: StoredPack): Promise<void> {
    this.packs.set(pack.id, clone(pack));
  }

  async list(): Promise<StoredPack[]> {
    return [...this.packs.values()].sort((a, b) => b.importedAt - a.importedAt).map(clone);
  }

  async remove(id: string): Promise<void> {
    this.packs.delete(id);
  }
}

const DB_NAME = "beast-library";
const STORE_NAME = "packs";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("could not open library IndexedDB"));
  });
}

export class IdbLibraryStore implements LibraryStore {
  readonly kind = "indexeddb" as const;

  private db(): Promise<IDBDatabase> {
    return openDb();
  }

  async save(pack: StoredPack): Promise<void> {
    const db = await this.db();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(clone(pack));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("could not save pack"));
    });
  }

  async list(): Promise<StoredPack[]> {
    const db = await this.db();
    const items = await new Promise<StoredPack[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result as StoredPack[]);
      request.onerror = () => reject(request.error ?? new Error("could not list packs"));
    });
    return items.sort((a, b) => b.importedAt - a.importedAt);
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("could not remove pack"));
    });
  }
}

export function createLibraryStore(): LibraryStore {
  try {
    if (typeof indexedDB !== "undefined") return new IdbLibraryStore();
  } catch {
    // private mode / disabled storage
  }
  return new MemoryLibraryStore();
}
