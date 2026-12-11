import type { Project } from "./types";
import type { ProjectStore, StoredProject } from "./projectStore";
import { MemoryProjectStore } from "./projectStore";
import { deserializeProject, serializeProject } from "./serialize";

const DB_NAME = "beast";
const DB_VERSION = 2;
const STORE_NAME = "sets";
const AUTOSAVE_STORE = "autosave";
const AUTOSAVE_KEY = "autosave-solar-v2";

function cloneProject(project: Project): Project {
  return deserializeProject(serializeProject(project));
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error instanceof Error ? request.error : new Error("IndexedDB request failed"));
  });
}

/** Raw IndexedDB implementation, no dependency. */
export class IndexedDbProjectStore implements ProjectStore {
  readonly kind = "indexeddb" as const;
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(AUTOSAVE_STORE)) {
          db.createObjectStore(AUTOSAVE_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(
          request.error instanceof Error ? request.error : new Error("could not open IndexedDB"),
        );
    });
    return this.dbPromise;
  }

  async save(project: Project, name = "BEAST SET"): Promise<StoredProject> {
    const db = await this.open();
    const item: StoredProject = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      savedAt: Date.now(),
      project: cloneProject(project),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("could not save project"));
    });
    return { ...item, project: cloneProject(item.project) };
  }

  async load(id?: string): Promise<StoredProject | null> {
    const items = await this.list();
    const item = id ? items.find((candidate) => candidate.id === id) : items[0];
    return item ? { ...item, project: cloneProject(item.project) } : null;
  }

  async list(): Promise<StoredProject[]> {
    const db = await this.open();
    const items = await requestResult(
      db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll(),
    );
    return (items as StoredProject[])
      .sort((a, b) => b.savedAt - a.savedAt)
      .map((item) => ({ ...item, project: cloneProject(item.project) }));
  }

  async saveAutosave(project: Project): Promise<StoredProject> {
    const db = await this.open();
    const item: StoredProject = {
      id: AUTOSAVE_KEY,
      name: "AUTOSAVE",
      savedAt: Date.now(),
      project: cloneProject(project),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE, "readwrite");
      tx.objectStore(AUTOSAVE_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("could not save autosave"));
    });
    return { ...item, project: cloneProject(item.project) };
  }

  async loadAutosave(): Promise<StoredProject | null> {
    const db = await this.open();
    const item = await requestResult(
      db.transaction(AUTOSAVE_STORE, "readonly").objectStore(AUTOSAVE_STORE).get(AUTOSAVE_KEY),
    );
    if (!item) return null;
    const stored = item as StoredProject;
    return { ...stored, project: cloneProject(stored.project) };
  }

  async clearAutosave(): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE, "readwrite");
      tx.objectStore(AUTOSAVE_STORE).delete(AUTOSAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("could not clear autosave"));
    });
  }
}

/** Browser entry point: IndexedDB when available, in-memory fallback otherwise. */
export function createBrowserProjectStore(): ProjectStore {
  try {
    if (typeof indexedDB !== "undefined") return new IndexedDbProjectStore();
  } catch {
    // Private mode / blocked storage: keep the app usable with memory only.
  }
  return new MemoryProjectStore();
}
