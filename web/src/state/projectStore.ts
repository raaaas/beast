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
}
