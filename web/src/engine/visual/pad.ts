import type { Pad } from "../../state/types";
import { hashOfCode, toCode } from "./toCode";

/** True when code and stored hash both match the visual model's generated body. */
export function isVisualInSync(pad: Pad): boolean {
  if (!pad.visual) return false;
  const generatedHash = hashOfCode(toCode(pad.visual));
  return pad.visualHash === generatedHash && pad.visualHash === hashOfCode(pad.code);
}

/** A visual pad opens editable only when its generated hash is intact. */
export function canOpenVisualEditor(pad: Pad): boolean {
  return pad.source === "visual" && isVisualInSync(pad);
}

/** KEEP CODE: text wins, visual model/hash are dropped. */
export function keepCodePatch(): Pick<Pad, "source" | "visual" | "visualHash"> {
  return { source: "code", visual: undefined, visualHash: undefined };
}

/** BACK TO VISUAL: regenerate the code from the stored model. */
export function regenerateVisual(pad: Pad): { code: string; hash: string } | null {
  if (!pad.visual) return null;
  const code = toCode(pad.visual);
  return { code, hash: hashOfCode(code) };
}
