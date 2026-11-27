import type { PlayEngine } from "../engine/engine";
import type { ProjectStore } from "../state/projectStore";
import { StudioShell } from "./studio/StudioShell";
import { useStudio } from "./studio/useStudio";

/**
 * M2 app shell: one shared Studio (project, selection, engine clock) feeds the
 * PLAY, CODE, MIXER and SET screens. LIBRARY/AI are visibly disabled until M5/M4.
 */
export function App({ engine, store }: { engine?: PlayEngine | null; store?: ProjectStore }) {
  const studio = useStudio(engine ?? null, store);
  return <StudioShell studio={studio} />;
}
