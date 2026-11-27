import type { PlayEngine } from "../../engine/engine";
import { StudioShell } from "../studio/StudioShell";
import { useStudio } from "../studio/useStudio";

/**
 * M1-compatible entry point used by tests and by anyone embedding just the
 * Play screen. The app shell (App) owns one Studio shared by all screens.
 */
export function PlayScreen({ engine }: { engine?: PlayEngine | null }) {
  const studio = useStudio(engine ?? null);
  return <StudioShell studio={studio} initialTab="play" />;
}
