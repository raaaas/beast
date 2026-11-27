import type { Pad, Project } from "../state/types";

/** AI may only touch unlocked pads whose column has aiAllowed=true. */
export function eligiblePads(project: Project): Pad[] {
  const allowed = new Map(project.channels.map((channel) => [channel.col, channel.aiAllowed]));
  return project.pads.filter((pad) => !pad.locked && allowed.get(pad.col) === true);
}
