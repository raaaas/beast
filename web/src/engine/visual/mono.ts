import type { MonoModel } from "../../state/types";
import { degreeToMidi, midiToFreq, scaleString } from "./scale";

function fmt(value: number, digits = 3): string {
  return String(Number(value.toFixed(digits)));
}

interface NoteTokens {
  tokens: string;
  gain: string;
  frequencies: string;
  hasAccent: boolean;
  count: number;
}

function buildTokens(model: MonoModel): NoteTokens {
  const notes = [...model.notes]
    .filter((note) => note.step >= 0 && note.step < model.steps)
    .sort((a, b) => a.step - b.step);
  const tokens: string[] = [];
  const gain: string[] = [];
  const frequencies: string[] = [];
  let cursor = 0;
  let index = 0;
  let hasAccent = false;

  while (cursor < model.steps) {
    const note = notes[index];
    if (note && note.step === cursor) {
      const len = Math.max(1, Math.min(model.steps - cursor, Math.round(note.len)));
      tokens.push(len > 1 ? `${note.degree}@${len}` : `${note.degree}`);
      gain.push(fmt(model.synth.gain * (note.accent ? 1 : 0.72)));
      frequencies.push(fmt(midiToFreq(degreeToMidi(model, note.degree), model.a4, model.detuneCents), 2));
      hasAccent ||= Boolean(note.accent);
      cursor += len;
      index++;
    } else {
      tokens.push("~");
      gain.push(fmt(model.synth.gain * 0.72));
      frequencies.push("440");
      cursor++;
    }
  }

  return {
    tokens: tokens.join(" "),
    gain: gain.join(" "),
    frequencies: frequencies.join(" "),
    hasAccent,
    count: notes.length,
  };
}

export function monoBody(model: MonoModel): string {
  const built = buildTokens(model);
  if (built.count === 0) return "silence";

  let code = `n("${built.tokens}").scale("${scaleString(model)}")`;
  if (model.transpose !== 0) code += `.transpose(${fmt(model.transpose)})`;
  code += `.s("${model.synth.wave}")`;
  code += `.lpf(${fmt(model.synth.cutoff, 0)}).lpq(${fmt(model.synth.resonance)})`;
  code += `.lpenv(${fmt(model.synth.envMod)})`;
  code += `.decay(${fmt(model.synth.decay)})`;
  code += `.distort(${fmt(model.synth.distort)})`;
  code += built.hasAccent ? `.gain("${built.gain}")` : `.gain(${fmt(model.synth.gain)})`;

  // detune/432Hz cannot be expressed through .detune for stock oscillators;
  // write exact frequencies instead (superdough uses `freq` over `note`).
  if (model.detuneCents !== 0 || model.a4 !== 440) code += `.freq("${built.frequencies}")`;

  const lfo = model.synth.lfo;
  if (lfo && lfo.depth > 0 && lfo.shape !== "random") {
    code += `.lfo({ c: "cutoff", shape: "${lfo.shape}", rate: ${fmt(lfo.rate)}, depth: ${fmt(lfo.depth)} })`;
  }
  return code;
}
