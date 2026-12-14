import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { createDemoProject } from "../../state/demoProject";
import { createBrowserProjectStore } from "../../state/idbProjectStore";
import type { ProjectStore, StoredProject } from "../../state/projectStore";
import { deserializeProject } from "../../state/serialize";
import type { Project } from "../../state/types";

export interface ProjectLibrary {
  store: ProjectStore;
  savedSets: StoredProject[];
  hydrated: boolean;
  recoveryNotice: string | null;
  refreshSaved(): Promise<void>;
  saveProject(name: string): Promise<void>;
  loadProject(id: string): Promise<void>;
  newProject(): void;
  importProject(json: string): boolean;
  autosave(project: Project): Promise<void>;
  flushAutosave(): Promise<void>;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stamp(value: number): string {
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/**
 * Persistence side of the Studio: named saves plus the M8 autosave slot.
 *
 * Recovery policy: the autosave wins only when it is newer than the newest
 * manual save. A corrupt autosave is cleared and the latest manual save (or
 * the in-memory demo set) is used, with a notice in SET. Never blank.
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
  const [hydrated, setHydrated] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  const refreshSaved = useCallback(async () => {
    try {
      setSavedSets(await store.list());
    } catch (error) {
      console.warn("[BEAST] could not read project storage", error);
      flash("COULD NOT READ STORAGE");
    }
  }, [flash, store]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    void (async () => {
      let items: StoredProject[] = [];
      try {
        items = await store.list();
        setSavedSets(items);
      } catch (error) {
        console.warn("[BEAST] auto-load failed", error);
      }
      const latest = items[0] ?? null;
      let auto: StoredProject | null = null;
      let corrupt = false;
      try {
        auto = (await store.loadAutosave?.()) ?? null;
      } catch (error) {
        corrupt = true;
        console.warn("[BEAST] autosave corrupt", error);
        await store.clearAutosave?.().catch(() => undefined);
      }
      try {
        if (auto && (!latest || auto.savedAt > latest.savedAt)) {
          hydrateProject(auto.project);
          setRecoveryNotice(`RECOVERED AUTOSAVE ${stamp(auto.savedAt)}`);
        } else if (latest) {
          hydrateProject(latest.project);
          if (corrupt) {
            setRecoveryNotice(`AUTOSAVE WAS CORRUPT — LOADED ${latest.name}`);
          }
        } else if (corrupt) {
          setRecoveryNotice("AUTOSAVE WAS CORRUPT — DEMO SET LOADED");
        } else {
          hydrateProject(getProject());
        }
      } finally {
        setHydrated(true);
      }
    })();
  }, [getProject, hydrateProject, store]);

  const saveProject = useCallback(
    async (name: string) => {
      try {
        const item = await store.save(getProject(), name.trim() || "BEAST SET");
        await store.clearAutosave?.().catch(() => undefined);
        setRecoveryNotice(null);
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
        await store.clearAutosave?.().catch(() => undefined);
        setRecoveryNotice(null);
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
    void store.clearAutosave?.().catch(() => undefined);
    setRecoveryNotice(null);
    flash("NEW PROJECT — DEMO SET");
  }, [flash, replaceProject, store]);

  const importProject = useCallback(
    (json: string) => {
      try {
        replaceProject(deserializeProject(json));
        void store.clearAutosave?.().catch(() => undefined);
        setRecoveryNotice(null);
        flash("PROJECT IMPORTED");
        return true;
      } catch (error: unknown) {
        flash(`IMPORT FAILED: ${errorText(error)}`);
        return false;
      }
    },
    [flash, replaceProject, store],
  );

  const autosave = useCallback(
    async (project: Project) => {
      if (!store.saveAutosave) return;
      try {
        await store.saveAutosave(project);
      } catch (error) {
        console.warn("[BEAST] autosave failed", error);
        setRecoveryNotice("AUTOSAVE FAILED — MANUAL SAVE RECOMMENDED");
      }
    },
    [store],
  );

  const flushAutosave = useCallback(() => autosave(getProject()), [autosave, getProject]);

  return {
    store,
    savedSets,
    hydrated,
    recoveryNotice,
    refreshSaved,
    saveProject,
    loadProject,
    newProject,
    importProject,
    autosave,
    flushAutosave,
  };
}
