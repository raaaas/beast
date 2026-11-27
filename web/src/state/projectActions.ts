import type { Channel, Master, Pad, Project } from "./types";

export function updatePad(project: Project, padId: string, patch: Partial<Pad>): Project {
  return {
    ...project,
    pads: project.pads.map((pad) => (pad.id === padId ? { ...pad, ...patch } : pad)),
  };
}

export function updateChannel(project: Project, col: number, patch: Partial<Channel>): Project {
  return {
    ...project,
    channels: project.channels.map((channel) =>
      channel.col === col ? { ...channel, ...patch } : channel,
    ),
  };
}

export function updateMaster(project: Project, patch: Partial<Master>): Project {
  return { ...project, master: { ...project.master, ...patch } };
}

export function clampBpm(bpm: number): number {
  const clamped = Math.min(200, Math.max(60, bpm));
  return Math.round(clamped * 10) / 10;
}

export function updateBpm(project: Project, bpm: number): Project {
  return updateMaster(project, { bpm: clampBpm(bpm) });
}

export function labelIsValid(label: string): boolean {
  return label.trim().length > 0 && label.length <= 10;
}
