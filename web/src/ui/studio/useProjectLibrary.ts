import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { createDemoProject } from "../../state/demoProject";
import { createBrowserProjectStore } from "../../state/idbProjectStore";
import type { ProjectStore, StoredProject } from "../../state/projectStore";
import { deserializeProject } from "../../state/serialize";
import type { Project } from "../../state/types";

export interface ProjectLibrary {
  store: ProjectStore;
  savedSets: StoredProject[];
  refreshSaved(): Promise<void>;
  saveProject(name: string): Promise<void>;
  loadProject(id: string): Promise<void>;
  newProject(): void;
  importProject(json: string): boolean;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Persistence side of the Studio: raw IndexedDB/memory store, saved-set list,
 * manual save/load, JSON import and demo reset. Auto-loads the latest set once
 * on mount (manual saves only; autosave is M8).
 */
export function useProjectLibrary({
  storeArg,
  getProject,
  hydrateProject,
  replaceProject,
  flash,
}: {
  storeArg?: ProjectStore;
  getProject: () => Project;
  hydrateProject: (project: Project) => void;
  replaceProject: (project: Project) => void;
  flash: (text: string) => void;
}): ProjectLibrary {
  const storeRef = useRef<ProjectStore | null>(null);
  const store = storeRef.current ?? (storeRef.current = storeArg ?? createBrowserProjectStore());
  const [savedSets, setSavedSets] = useState<StoredProject[]>([]);
  const hydrated = useRef(false);

  const refreshSaved = useCallback(async () => {
    try {
      setSavedSets(await store.list());
    } catch (error) {
      console.warn("[BEAST] could not read project storage", error);
      flash("COULD NOT READ STORAGE");
    }
  }, [flash, store]);

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    void store
      .list()
      .then((items) => {
        setSavedSets(items);
        const latest = items[0];
        if (latest) hydrateProject(latest.project);
      })
      .catch((error: unknown) => console.warn("[BEAST] auto-load failed", error));
  }, [hydrateProject, store]);

  const saveProject = useCallback(
    async (name: string) => {
      try {
        const item = await store.save(getProject(), name.trim() || "BEAST SET");
        await refreshSaved();
        flash(`SAVED ${item.name}`);
      } catch (error: unknown) {
        flash(`SAVE FAILED: ${errorText(error)}`);
      }
    },
    [flash, getProject, refreshSaved, store],
  );

  const loadProject = useCallback(
    async (id: string) => {
      try {
        const item = await store.load(id);
        if (!item) {
          flash("SET NOT FOUND");
          return;
        }
        replaceProject(item.project);
        await refreshSaved();
        flash(`LOADED ${item.name}`);
      } catch (error: unknown) {
        flash(`LOAD FAILED: ${errorText(error)}`);
      }
    },
    [flash, refreshSaved, replaceProject, store],
  );

  const newProject = useCallback(() => {
    replaceProject(createDemoProject());
    flash("NEW PROJECT — DEMO SET");
  }, [flash, replaceProject]);

  const importProject = useCallback(
    (json: string) => {
      try {
        replaceProject(deserializeProject(json));
        flash("PROJECT IMPORTED");
        return true;
      } catch (error: unknown) {
        flash(`IMPORT FAILED: ${errorText(error)}`);
        return false;
      }
    },
    [flash, replaceProject],
  );

  return {
    store,
    savedSets,
    refreshSaved,
    saveProject,
    loadProject,
    newProject,
    importProject,
  };
}
