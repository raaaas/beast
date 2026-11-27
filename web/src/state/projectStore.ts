import type { Project } from "./types";
import { deserializeProject, serializeProject } from "./serialize";

export interface StoredProject {
  id: string;
  name: string;
  savedAt: number;
  project: Project;
}

/** Small storage interface; raw IndexedDB and memory implementations below. */
export interface ProjectStore {
  readonly kind: "indexeddb" | "memory";
  save(project: Project, name?: string): Promise<StoredProject>;
  load(id?: string): Promise<StoredProject | null>;
  list(): Promise<StoredProject[]>;
  /** M8 crash-safe slot, separate from named saves. */
  saveAutosave?(project: Project): Promise<StoredProject>;
  loadAutosave?(): Promise<StoredProject | null>;
  clearAutosave?(): Promise<void>;
}

function cloneProject(project: Project): Project {
  return deserializeProject(serializeProject(project));
}

function newId(): string {
  return `set-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export class MemoryProjectStore implements ProjectStore {
  readonly kind = "memory" as const;
  private items = new Map<string, StoredProject>();
  private autosave: StoredProject | null = null;

  async save(project: Project, name = "BEAST SET"): Promise<StoredProject> {
    const item: StoredProject = {
      id: newId(),
      name,
      savedAt: Date.now(),
      project: cloneProject(project),
    };
    this.items.set(item.id, item);
    return { ...item, project: cloneProject(item.project) };
  }

  async load(id?: string): Promise<StoredProject | null> {
    const items = await this.list();
    const item = id ? items.find((candidate) => candidate.id === id) : items[0];
    return item ? { ...item, project: cloneProject(item.project) } : null;
  }

  async list(): Promise<StoredProject[]> {
    return [...this.items.values()]
      .sort((a, b) => b.savedAt - a.savedAt)
      .map((item) => ({ ...item, project: cloneProject(item.project) }));
  }

  async saveAutosave(project: Project): Promise<StoredProject> {
    this.autosave = { id: "autosave", name: "AUTOSAVE", savedAt: Date.now(), project: cloneProject(project) };
    return { ...this.autosave, project: cloneProject(this.autosave.project) };
  }

  async loadAutosave(): Promise<StoredProject | null> {
    return this.autosave
      ? { ...this.autosave, project: cloneProject(this.autosave.project) }
      : null;
  }

  async clearAutosave(): Promise<void> {
    this.autosave = null;
  }
}
