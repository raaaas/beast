import type { Channel, Pad, Project } from "../state/types";

/**
 * Pure program composer (spec section 5). One `$:` line per audible pad:
 *   $: (<pad.code>).gain(g).pan(p).lpf(cutoff)
 * plus one `all(...)` line for master postgain/room.
 *
 * Verified Strudel semantics (1.3.0):
 * - Each `$:` label becomes `pattern.p('$')`; the repl stacks every labelled
 *   pattern before applying `all()` transforms (core/transpiler.mjs labelToP,
 *   core/repl.mjs evaluate).
 * - `gain` sets the per-event gain stage and `postgain` the final master gain
 *   stage (superdough/superdough.mjs), so channel gain and master volume do not
 *   overwrite each other.
 * - `lpf` is the alias that writes the `cutoff` control (core/controls.mjs).
 */

export type ComposeChannel = Pick<Channel, "gain" | "pan" | "lpf" | "muted" | "solo">;

function fmt(value: number): string {
  if (!Number.isFinite(value)) return "1";
  return String(Math.round(value * 1000) / 1000);
}

export function isChannelAudible(channel: ComposeChannel, anySolo: boolean): boolean {
  // Solo overrides mute: a soloed channel sounds even when muted.
  return anySolo ? channel.solo : !channel.muted;
}

/**
 * Compose the Strudel program for a set of active pads.
 * Pure: no engine, no audio, no globals.
 */
export function composeProgram(project: Project, activePadIds: readonly string[]): string {
  const wanted = new Set(activePadIds);
  const anySolo = project.channels.some((channel) => channel.solo);
  const pads = project.pads
    .filter((pad) => wanted.has(pad.id))
    .sort((a, b) => a.col - b.col || a.row - b.row);

  const lines: string[] = [];

  for (const pad of pads) {
    const channel = project.channels.find((candidate) => candidate.col === pad.col);
    if (!channel || !isChannelAudible(channel, anySolo)) continue;
    lines.push(padLine(pad, project, channel));
  }

  const masterCode = project.masterCode.trim();
  if (masterCode) lines.push(masterCode);

  if (lines.length === 0) return "silence";

  const master = project.master;
  lines.push(`all((x) => x.postgain(${fmt(master.volume)}).room(${fmt(master.reverb)}))`);
  return lines.join("\n");
}

/** Count active `$:` pattern layers in a composed Strudel program. */
export function countProgramLayers(program: string): number {
  if (!program || program.trim() === "silence") return 0;
  let count = 0;
  for (const line of program.split("\n")) {
    if (line.trimStart().startsWith("$:")) count++;
  }
  return count;
}

function padLine(pad: Pad, project: Project, channel: Channel): string {
  // Master filter clamps channel low-pass so we never have to apply a second
  // (last-wins) lpf transform on top of the channel one.
  const cutoff = Math.min(channel.lpf, project.master.filter);
  const expression = pad.code.trim();
  const hasOwnLpf = /\.lpf\s*\(/.test(expression);
  // Preserve pad-level resonant filter sweeps when the mixer LPF is wide open (>= 17.9 kHz);
  // apply channel/master cutoff whenever dialed down or when the pad has no own LPF.
  const lpfPart = cutoff < 17900 || !hasOwnLpf ? `.lpf(${fmt(cutoff)})` : "";
  // Isolate each mixer column on its own Superdough orbit so concurrent pads never collide
  // on shared orbit delay/reverb buses.
  const orbitPart = `.orbit(${pad.col + 1})`;
  return `$: (${expression}).gain(${fmt(channel.gain)}).pan(${fmt(channel.pan)})${lpfPart}${orbitPart}`;
}
