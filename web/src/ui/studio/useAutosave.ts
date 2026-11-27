import { useEffect } from "preact/hooks";
import type { Project } from "../../state/types";

/**
 * Crash-safe autosave: 2.5 s debounce after project changes, plus a synchronous
 * flush request on visibilitychange/pagehide/beforeunload. IndexedDB writes are
 * async, so the unload flush is best-effort; visibilitychange is the reliable
 * mobile path.
 */
export function useAutosave({
  project,
  hydrated,
  save,
  flush,
}: {
  project: Project;
  hydrated: boolean;
  save: (project: Project) => Promise<void>;
  flush: () => Promise<void>;
}): void {
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => void save(project), 2500);
    return () => clearTimeout(timer);
  }, [hydrated, project, save]);

  useEffect(() => {
    if (!hydrated) return;
    const flushNow = () => void flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushNow);
    window.addEventListener("beforeunload", flushNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("beforeunload", flushNow);
    };
  }, [flush, hydrated]);
}
