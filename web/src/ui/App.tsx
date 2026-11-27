import type { PlayEngine } from "../engine/engine";
import { PlayScreen } from "./play/PlayScreen";

/**
 * M1 app shell: the Play screen. Other screens (CODE, MIXER, ...) arrive in M2.
 * `engine` is injected from main.tsx so jsdom tests never import the Strudel
 * audio bundle.
 */
export function App({ engine }: { engine?: PlayEngine | null }) {
  return <PlayScreen engine={engine ?? null} />;
}
