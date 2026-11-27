import type { VisualModel } from "../../state/types";
import { drumsBody } from "./drums";
import { hashCodeBody, withHashHeader } from "./hash";
import { monoBody } from "./mono";

/** Canonical Strudel code: one expression, hash header covering the body. */
export function toCode(model: VisualModel): string {
  const body = model.type === "drums" ? drumsBody(model) : monoBody(model);
  return withHashHeader(body);
}

export function hashOfCode(code: string): string {
  return hashCodeBody(code);
}
