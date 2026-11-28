// LAUNCHPAD synth bank — every sample is rendered offline in-browser, so the
// pad always has a full sound library with zero network. Generators only
// schedule nodes into an OfflineAudioContext; buildSynthBank() renders each
// spec in its own context and hands the buffers to library.ts.

import type { LPCategory } from "./types";

const SR = 44100;

export interface SynthSpec {
  id: string;
  /** display name, uppercase, <= 10 chars so it doubles as a pad label */
  name: string;
  category: LPCategory;
  color: string;
  seconds: number;
  /** schedule all nodes; buildSynthBank() calls startRendering() */
  render: (ctx: OfflineAudioContext, bpm: number) => void;
}

// hot pink family for drums, violet bass, cyan melodic, orange fx, white vox, red loops
const COL_KICK = "#ff2d78";
const COL_SNARE = "#ff5c9e";
const COL_HAT = "#ff70b0";
const COL_PERC = "#ff3d6e";
const COL_BASS = "#8b5cf6";
const COL_MEL = "#22d3ee";
const COL_FX = "#fb923c";
const COL_VOX = "#e2e8f0";
const COL_LOOP = "#ef4444";

// ---------- tiny node helpers (shared with the loop pattern builders) ----------

function noiseSrc(ctx: BaseAudioContext, dur: number): AudioBufferSourceNode {
  const len = Math.max(32, Math.ceil(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

/** Envelope gain into `dest`: linear attack, exponential decay. */
function env(dest: AudioNode, t0: number, peak: number, a: number, d: number): GainNode {
  const g = dest.context.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, peak), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  g.connect(dest);
  return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  return o;
}

function filt(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.8): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function start(node: AudioScheduledSourceNode, t0: number, dur: number): void {
  node.start(t0);
  node.stop(t0 + dur + 0.05);
}

/** Soft-clip curve; k = 0..~20, normalized so full scale stays full scale. */
function driveCurve(k: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(n);
  const kk = Math.max(0.001, k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * kk) / Math.tanh(kk);
  }
  return curve;
}

// ---------- drum hit builders (also lay down the loop patterns) ----------

function kickHit(dest: AudioNode, t0: number, f0 = 130, f1 = 42, dur = 0.3, peak = 1): void {
  const ctx = dest.context;
  const o = osc(ctx, "sine", f1);
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + Math.min(0.1, dur * 0.4));
  o.connect(env(dest, t0, peak, 0.003, dur));
  start(o, t0, dur + 0.1);
}

function noiseHit(
  dest: AudioNode,
  t0: number,
  dur: number,
  ftype: BiquadFilterType,
  freq: number,
  q: number,
  peak: number,
  a = 0.002,
): void {
  const ctx = dest.context;
  const n = noiseSrc(ctx, dur + 0.05);
  const f = filt(ctx, ftype, freq, q);
  n.connect(f);
  f.connect(env(dest, t0, peak, a, dur));
  start(n, t0, dur + 0.05);
}

function snareHit(dest: AudioNode, t0: number, peak = 1, toneHz = 185, dec = 0.18): void {
  const ctx = dest.context;
  const o = osc(ctx, "triangle", toneHz);
  o.frequency.setValueAtTime(toneHz * 1.4, t0);
  o.frequency.exponentialRampToValueAtTime(toneHz, t0 + 0.03);
  o.connect(env(dest, t0, peak * 0.7, 0.002, dec));
  start(o, t0, dec + 0.05);
  noiseHit(dest, t0, dec, "bandpass", 1900, 0.7, peak * 0.85);
}

function clapHit(dest: AudioNode, t0: number, peak = 1): void {
  // 3 tight bursts + a short tail reads as a clap
  noiseHit(dest, t0, 0.03, "bandpass", 1200, 1.2, peak * 0.6);
  noiseHit(dest, t0 + 0.012, 0.03, "bandpass", 1200, 1.2, peak * 0.7);
  noiseHit(dest, t0 + 0.026, 0.16, "bandpass", 1100, 1, peak);
}

function hatHit(dest: AudioNode, t0: number, dur: number, peak: number, freq = 8200): void {
  noiseHit(dest, t0, dur, "highpass", freq, 0.7, peak, 0.001);
}

// ---------- generators ----------

// kicks ----------------------------------------------------------------------

function gKickSub(ctx: OfflineAudioContext): void {
  kickHit(ctx.destination, 0, 130, 42, 0.42, 1);
}

function gKickDstr(ctx: OfflineAudioContext): void {
  const bus = ctx.createGain();
  const ws = ctx.createWaveShaper();
  ws.curve = driveCurve(8);
  bus.connect(ws);
  ws.connect(ctx.destination);
  kickHit(bus, 0, 150, 40, 0.35, 1.2);
}

function gKick808(ctx: OfflineAudioContext): void {
  kickHit(ctx.destination, 0, 90, 48, 1.0, 1);
}

function gKickClick(ctx: OfflineAudioContext): void {
  kickHit(ctx.destination, 0, 110, 50, 0.22, 0.9);
  noiseHit(ctx.destination, 0, 0.02, "highpass", 4000, 0.7, 0.7, 0.001);
}

function gKickLofi(ctx: OfflineAudioContext): void {
  const bus = ctx.createGain();
  const lp = filt(ctx, "lowpass", 320, 1.2);
  bus.connect(lp);
  lp.connect(ctx.destination);
  kickHit(bus, 0, 100, 45, 0.3, 1.1);
}

function gKickPunch(ctx: OfflineAudioContext): void {
  kickHit(ctx.destination, 0, 200, 55, 0.18, 1);
  noiseHit(ctx.destination, 0, 0.015, "bandpass", 2500, 1, 0.5, 0.001);
}

function gKickDeep(ctx: OfflineAudioContext): void {
  kickHit(ctx.destination, 0, 80, 30, 0.7, 1.05);
}

// snares ---------------------------------------------------------------------

function gSnareNoise(ctx: OfflineAudioContext): void {
  snareHit(ctx.destination, 0, 1, 200, 0.2);
}

function gSnareTight(ctx: OfflineAudioContext): void {
  snareHit(ctx.destination, 0, 0.95, 240, 0.09);
}

function gSnareFat(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "sine", 100);
  o.frequency.exponentialRampToValueAtTime(70, 0.2);
  o.connect(env(dest, 0, 1, 0.004, 0.28));
  start(o, 0, 0.35);
  noiseHit(dest, 0, 0.3, "lowpass", 1400, 0.7, 0.8);
}

function gSnareRim(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "square", 1700);
  o.connect(env(dest, 0, 0.7, 0.001, 0.035));
  start(o, 0, 0.05);
  noiseHit(dest, 0, 0.03, "highpass", 6000, 0.7, 0.6, 0.001);
}

function gSnareClap(ctx: OfflineAudioContext): void {
  clapHit(ctx.destination, 0, 1);
}

function gSnareSide(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "sine", 1800);
  o.connect(env(dest, 0, 0.9, 0.001, 0.04));
  start(o, 0, 0.06);
  noiseHit(dest, 0, 0.02, "highpass", 5000, 0.7, 0.4, 0.001);
}

function gSnareBrk(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  snareHit(dest, 0, 1.05, 170, 0.24);
  noiseHit(dest, 0, 0.12, "bandpass", 1100, 0.6, 0.7);
}

// hats -----------------------------------------------------------------------

function gHatCls(ctx: OfflineAudioContext): void {
  hatHit(ctx.destination, 0, 0.05, 0.8, 8200);
}

function gHatOpen(ctx: OfflineAudioContext): void {
  noiseHit(ctx.destination, 0, 0.38, "bandpass", 7500, 0.9, 0.7, 0.001);
}

function gHatMetal(ctx: OfflineAudioContext): void {
  // 808-style cymbal circuit: stacked square partials -> bandpass -> highpass
  const dest = ctx.destination;
  const bp = filt(ctx, "bandpass", 10000, 1.4);
  const hp = filt(ctx, "highpass", 7000, 0.7);
  bp.connect(hp);
  hp.connect(env(dest, 0, 0.7, 0.001, 0.09));
  for (const f of [263, 400, 421, 474, 587, 845]) {
    const o = osc(ctx, "square", f * 4);
    o.connect(bp);
    start(o, 0, 0.12);
  }
}

function gHatShaker(ctx: OfflineAudioContext): void {
  noiseHit(ctx.destination, 0, 0.09, "bandpass", 5200, 1.6, 0.7, 0.02);
}

function gHatRide(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const bp = filt(ctx, "bandpass", 9000, 1.2);
  const hp = filt(ctx, "highpass", 6000, 0.7);
  bp.connect(hp);
  hp.connect(env(dest, 0, 0.55, 0.002, 0.6));
  for (const f of [321, 463, 587, 833]) {
    const o = osc(ctx, "square", f * 4);
    o.connect(bp);
    start(o, 0, 0.7);
  }
  const ping = osc(ctx, "sine", 3200);
  ping.connect(env(dest, 0, 0.35, 0.001, 0.5));
  start(ping, 0, 0.6);
}

function gHatChime(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  for (const [f, p] of [
    [2093, 0.7],
    [2637, 0.5],
    [3951, 0.3],
  ] as const) {
    const o = osc(ctx, "sine", f);
    o.connect(env(dest, 0, p, 0.001, 0.8));
    start(o, 0, 0.9);
  }
}

function gHatTick(ctx: OfflineAudioContext): void {
  hatHit(ctx.destination, 0, 0.018, 0.8, 9000);
}

// perc -----------------------------------------------------------------------

function tomHit(ctx: OfflineAudioContext, f0: number, f1: number, dur: number, peak = 1): void {
  const o = osc(ctx, "sine", f0);
  o.frequency.exponentialRampToValueAtTime(f1, dur * 0.6);
  o.connect(env(ctx.destination, 0, peak, 0.003, dur));
  start(o, 0, dur + 0.05);
}

function gTomLow(ctx: OfflineAudioContext): void {
  tomHit(ctx, 110, 68, 0.4);
}

function gTomMid(ctx: OfflineAudioContext): void {
  tomHit(ctx, 165, 105, 0.3, 0.95);
}

function gTomHigh(ctx: OfflineAudioContext): void {
  tomHit(ctx, 230, 150, 0.24, 0.9);
}

function gCowbell(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const bp = filt(ctx, "bandpass", 800, 1.2);
  bp.connect(env(dest, 0, 0.9, 0.002, 0.25));
  for (const f of [540, 800]) {
    const o = osc(ctx, "square", f);
    o.connect(bp);
    start(o, 0, 0.3);
  }
}

function gConga(ctx: OfflineAudioContext): void {
  tomHit(ctx, 320, 255, 0.18, 0.9);
}

function gWoodblock(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "square", 1900);
  const bp = filt(ctx, "bandpass", 1900, 8);
  o.connect(bp);
  bp.connect(env(dest, 0, 0.9, 0.001, 0.045));
  start(o, 0, 0.06);
  noiseHit(dest, 0, 0.02, "bandpass", 3000, 4, 0.4, 0.001);
}

function gClave(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "sine", 2500);
  o.connect(env(dest, 0, 0.85, 0.001, 0.03));
  start(o, 0, 0.05);
  const o2 = osc(ctx, "sine", 1000);
  o2.connect(env(dest, 0, 0.5, 0.001, 0.05));
  start(o2, 0, 0.07);
}

// bass -----------------------------------------------------------------------

function gBassSubC1(ctx: OfflineAudioContext): void {
  const o = osc(ctx, "sine", 32.7);
  o.connect(env(ctx.destination, 0, 1, 0.01, 1.3));
  start(o, 0, 1.4);
}

function gBassSubC2(ctx: OfflineAudioContext): void {
  const o = osc(ctx, "sine", 65.4);
  o.connect(env(ctx.destination, 0, 1, 0.01, 0.9));
  start(o, 0, 1.0);
}

function gBassSaw(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const lp = filt(ctx, "lowpass", 2500, 1);
  lp.frequency.exponentialRampToValueAtTime(220, 0.4);
  lp.connect(env(dest, 0, 0.9, 0.006, 0.45));
  const o = osc(ctx, "sawtooth", 55);
  o.connect(lp);
  start(o, 0, 0.55);
}

function gBassSquare(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const bus = ctx.createGain();
  const ws = ctx.createWaveShaper();
  ws.curve = driveCurve(4);
  const lp = filt(ctx, "lowpass", 900, 1);
  bus.connect(ws);
  ws.connect(lp);
  lp.connect(env(dest, 0, 0.8, 0.006, 0.4));
  const o = osc(ctx, "square", 82.4);
  o.connect(bus);
  start(o, 0, 0.5);
}

function gBassGlide(ctx: OfflineAudioContext): void {
  const o = osc(ctx, "sine", 110);
  o.frequency.exponentialRampToValueAtTime(55, 0.5);
  o.connect(env(ctx.destination, 0, 1, 0.01, 0.75));
  start(o, 0, 0.85);
}

function gBassDetune(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const lp = filt(ctx, "lowpass", 700, 0.8);
  lp.connect(env(dest, 0, 0.75, 0.01, 0.75));
  for (const f of [55, 55.6]) {
    const o = osc(ctx, "sawtooth", f);
    o.connect(lp);
    start(o, 0, 0.85);
  }
}

function gBassWobble(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const lp = filt(ctx, "lowpass", 300, 4);
  lp.frequency.setValueAtTime(300, 0);
  lp.frequency.linearRampToValueAtTime(1100, 0.25);
  lp.frequency.linearRampToValueAtTime(300, 0.5);
  lp.frequency.linearRampToValueAtTime(1100, 0.75);
  lp.frequency.linearRampToValueAtTime(300, 1.0);
  lp.connect(env(dest, 0, 0.9, 0.01, 0.95));
  const o = osc(ctx, "sawtooth", 55);
  o.connect(lp);
  start(o, 0, 1.05);
}

// melodic --------------------------------------------------------------------

function chordStab(ctx: OfflineAudioContext, freqs: number[], cutoff: number): void {
  const dest = ctx.destination;
  const lp = filt(ctx, "lowpass", cutoff, 1);
  lp.connect(env(dest, 0, 0.55, 0.008, 0.85));
  for (const f of freqs) {
    const o = osc(ctx, "sawtooth", f);
    o.connect(lp);
    start(o, 0, 0.95);
  }
}

function gMelMinor(ctx: OfflineAudioContext): void {
  chordStab(ctx, [220, 261.63, 329.63], 1800);
}

function gMelMajor(ctx: OfflineAudioContext): void {
  chordStab(ctx, [220, 277.18, 329.63], 1800);
}

function pluck(dest: AudioNode, t0: number, freq: number, peak = 0.6, dec = 0.18): void {
  const ctx = dest.context;
  const o = osc(ctx, "triangle", freq);
  o.connect(env(dest, t0, peak, 0.004, dec));
  start(o, t0, dec + 0.05);
}

function gMelPluck(ctx: OfflineAudioContext): void {
  const notes = [220, 261.63, 329.63, 440];
  notes.forEach((f, i) => pluck(ctx.destination, i * 0.12, f));
}

function gMelArpUp(ctx: OfflineAudioContext): void {
  const notes = [220, 277.18, 329.63, 440, 554.37, 659.26];
  notes.forEach((f, i) => pluck(ctx.destination, i * 0.09, f, 0.5, 0.14));
}

function gMelBell(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "sine", 880);
  o.connect(env(dest, 0, 0.7, 0.002, 1.4));
  start(o, 0, 1.5);
  // inharmonic partial sells "bell"
  const o2 = osc(ctx, "sine", 880 * 2.756);
  o2.connect(env(dest, 0, 0.25, 0.002, 0.7));
  start(o2, 0, 0.8);
}

function gMelOrgan(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const e = env(dest, 0, 0.5, 0.02, 0.55);
  for (const f of [220, 440, 660, 880]) {
    const o = osc(ctx, "sine", f);
    o.connect(e);
    start(o, 0, 0.7);
  }
}

function gMelPad(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const lp = filt(ctx, "lowpass", 1200, 0.6);
  lp.connect(env(dest, 0, 0.4, 0.3, 1.7));
  for (const f of [220, 220.8, 329.63, 330.4]) {
    const o = osc(ctx, "sawtooth", f);
    o.connect(lp);
    start(o, 0, 2.1);
  }
}

// fx -------------------------------------------------------------------------

function gFxSweepUp(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const n = noiseSrc(ctx, 2.1);
  const bp = filt(ctx, "bandpass", 120, 2);
  bp.frequency.setValueAtTime(120, 0);
  bp.frequency.exponentialRampToValueAtTime(9000, 1.9);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.001, 0);
  e.gain.exponentialRampToValueAtTime(0.9, 1.9);
  e.gain.exponentialRampToValueAtTime(0.0001, 2.05);
  n.connect(bp);
  bp.connect(e);
  e.connect(dest);
  start(n, 0, 2.1);
}

function gFxDown(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const n = noiseSrc(ctx, 1.7);
  const bp = filt(ctx, "bandpass", 8000, 2);
  bp.frequency.setValueAtTime(8000, 0);
  bp.frequency.exponentialRampToValueAtTime(120, 1.55);
  n.connect(bp);
  bp.connect(env(dest, 0, 0.9, 0.02, 1.6));
  start(n, 0, 1.7);
}

function gFxZap(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  const o = osc(ctx, "sawtooth", 1400);
  o.frequency.exponentialRampToValueAtTime(50, 0.11);
  o.connect(env(dest, 0, 0.9, 0.002, 0.14));
  start(o, 0, 0.2);
  noiseHit(dest, 0, 0.02, "highpass", 3000, 0.7, 0.4, 0.001);
}

function gFxLaser(ctx: OfflineAudioContext): void {
  const dest = ctx.destination;
  for (const t of [0, 0.14]) {
    const o = osc(ctx, "square", 2200);
    o.frequency.exponentialRampToValueAtTime(400, t + 0.1);
    o.connect(env(dest, t, 0.55, 0.002, 0.1));
    start(o, t, 0.14);
  }
}

function gFxVinyl(ctx: OfflineAudioContext): void {
  // turntable power-off: pitch collapses as the gain fades
  const dest = ctx.destination;
  const o = osc(ctx, "sawtooth", 330);
  o.frequency.exponentialRampToValueAtTime(25, 0.85);
  o.connect(env(dest, 0, 0.8, 0.01, 0.95));
  start(o, 0, 1.0);
}

function gFxGate(ctx: OfflineAudioContext): void {
  // gated noise hit: chop a noise burst with a fast square LFO
  const dest = ctx.destination;
  const n = noiseSrc(ctx, 0.55);
  const hp = filt(ctx, "highpass", 2000, 0.7);
  const gate = ctx.createGain();
  gate.gain.value = 0.5;
  const lfo = osc(ctx, "square", 12);
  const depth = ctx.createGain();
  depth.gain.value = 0.5;
  lfo.connect(depth);
  depth.connect(gate.gain);
  n.connect(hp);
  hp.connect(gate);
  gate.connect(env(dest, 0, 0.8, 0.001, 0.5));
  start(n, 0, 0.55);
  start(lfo, 0, 0.55);
}

// vox — sawtooth through parallel bandpass formant filters -------------------

function voxHit(ctx: OfflineAudioContext, f1: number, f2: number, f3: number): void {
  const dest = ctx.destination;
  const e = env(dest, 0, 1, 0.03, 0.45);
  const o = osc(ctx, "sawtooth", 130);
  for (const [f, q, level] of [
    [f1, 10, 1],
    [f2, 12, 0.6],
    [f3, 14, 0.35],
  ] as const) {
    const bp = filt(ctx, "bandpass", f, q);
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(bp);
    bp.connect(g);
    g.connect(e);
  }
  start(o, 0, 0.55);
}

function gVoxAh(ctx: OfflineAudioContext): void {
  voxHit(ctx, 730, 1090, 2440);
}

function gVoxOh(ctx: OfflineAudioContext): void {
  voxHit(ctx, 400, 800, 2400);
}

function gVoxEh(ctx: OfflineAudioContext): void {
  voxHit(ctx, 530, 1840, 2400);
}

function gVoxOo(ctx: OfflineAudioContext): void {
  voxHit(ctx, 300, 870, 2240);
}

// loops — one synthesized bar, cut exactly to bar length so it loops clean ----

function loop4x4(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const dest = ctx.destination;
  for (let i = 0; i < 4; i++) {
    const t = i * spb;
    kickHit(dest, t, 130, 42, 0.3, 1);
    hatHit(dest, t, 0.045, 0.35, 9000);
    hatHit(dest, t + spb * 0.5, 0.12, 0.4, 7500);
  }
}

function loopBreak(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const dest = ctx.destination;
  for (const b of [0, 1.5, 2.75]) kickHit(dest, b * spb, 120, 45, 0.25, 0.95);
  for (const b of [1, 3]) snareHit(dest, b * spb, 0.95, 185, 0.16);
  for (let i = 0; i < 8; i++) hatHit(dest, i * spb * 0.5, 0.04, 0.3, 9000);
}

function loopHalf(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const dest = ctx.destination;
  kickHit(dest, 0, 100, 40, 0.45, 1);
  kickHit(dest, 1.75 * spb, 110, 45, 0.3, 0.8);
  snareHit(dest, 2 * spb, 1, 175, 0.22);
  snareHit(dest, 3.75 * spb, 0.4, 185, 0.08);
  for (let i = 0; i < 4; i++) hatHit(dest, i * spb, 0.06, 0.35, 8500);
}

function loopHouse(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const dest = ctx.destination;
  for (let i = 0; i < 4; i++) {
    kickHit(dest, i * spb, 120, 45, 0.28, 1);
    hatHit(dest, i * spb + spb * 0.5, 0.15, 0.45, 7000);
  }
  clapHit(dest, spb, 0.85);
  clapHit(dest, 3 * spb, 0.85);
}

// ---------------------------------------------------------------------------

/** The full bank: 56 generators across all nine categories. */
export const SYNTH_SPECS: SynthSpec[] = [
  { id: "kickSub", name: "KICK SUB", category: "kicks", color: COL_KICK, seconds: 0.5, render: gKickSub },
  { id: "kickDstr", name: "KICK DSTR", category: "kicks", color: COL_KICK, seconds: 0.45, render: gKickDstr },
  { id: "kick808", name: "KICK 808", category: "kicks", color: COL_KICK, seconds: 1.1, render: gKick808 },
  { id: "kickClick", name: "KICK CLICK", category: "kicks", color: COL_KICK, seconds: 0.3, render: gKickClick },
  { id: "kickLofi", name: "KICK LOFI", category: "kicks", color: COL_KICK, seconds: 0.4, render: gKickLofi },
  { id: "kickPunch", name: "KICK PUNCH", category: "kicks", color: COL_KICK, seconds: 0.28, render: gKickPunch },
  { id: "kickDeep", name: "KICK DEEP", category: "kicks", color: COL_KICK, seconds: 0.8, render: gKickDeep },

  { id: "snareNoise", name: "SNR NOISE", category: "snares", color: COL_SNARE, seconds: 0.3, render: gSnareNoise },
  { id: "snareTight", name: "SNR TIGHT", category: "snares", color: COL_SNARE, seconds: 0.2, render: gSnareTight },
  { id: "snareFat", name: "SNR FAT", category: "snares", color: COL_SNARE, seconds: 0.4, render: gSnareFat },
  { id: "snareRim", name: "SNR RIM", category: "snares", color: COL_SNARE, seconds: 0.12, render: gSnareRim },
  { id: "snareClap", name: "CLAP 3X", category: "snares", color: COL_SNARE, seconds: 0.3, render: gSnareClap },
  { id: "snareSide", name: "SIDESTICK", category: "snares", color: COL_SNARE, seconds: 0.12, render: gSnareSide },
  { id: "snareBrk", name: "SNR BRK", category: "snares", color: COL_SNARE, seconds: 0.35, render: gSnareBrk },

  { id: "hatCls", name: "HAT CLS", category: "hats", color: COL_HAT, seconds: 0.12, render: gHatCls },
  { id: "hatOpen", name: "HAT OPEN", category: "hats", color: COL_HAT, seconds: 0.5, render: gHatOpen },
  { id: "hatMetal", name: "HAT METL", category: "hats", color: COL_HAT, seconds: 0.2, render: gHatMetal },
  { id: "hatShaker", name: "HAT SHAKER", category: "hats", color: COL_HAT, seconds: 0.2, render: gHatShaker },
  { id: "hatRide", name: "RIDE", category: "hats", color: COL_HAT, seconds: 0.8, render: gHatRide },
  { id: "hatChime", name: "CHIME", category: "hats", color: COL_HAT, seconds: 1.0, render: gHatChime },
  { id: "hatTick", name: "HAT TICK", category: "hats", color: COL_HAT, seconds: 0.08, render: gHatTick },

  { id: "tomLow", name: "TOM LOW", category: "perc", color: COL_PERC, seconds: 0.5, render: gTomLow },
  { id: "tomMid", name: "TOM MID", category: "perc", color: COL_PERC, seconds: 0.4, render: gTomMid },
  { id: "tomHigh", name: "TOM HIGH", category: "perc", color: COL_PERC, seconds: 0.35, render: gTomHigh },
  { id: "cowbell", name: "COWBELL", category: "perc", color: COL_PERC, seconds: 0.35, render: gCowbell },
  { id: "conga", name: "CONGA", category: "perc", color: COL_PERC, seconds: 0.28, render: gConga },
  { id: "woodblock", name: "WOODBLCK", category: "perc", color: COL_PERC, seconds: 0.12, render: gWoodblock },
  { id: "clave", name: "CLAVE", category: "perc", color: COL_PERC, seconds: 0.12, render: gClave },

  { id: "bassSubC1", name: "SUB C1", category: "bass", color: COL_BASS, seconds: 1.5, render: gBassSubC1 },
  { id: "bassSubC2", name: "SUB C2", category: "bass", color: COL_BASS, seconds: 1.1, render: gBassSubC2 },
  { id: "bassSaw", name: "SAW STAB", category: "bass", color: COL_BASS, seconds: 0.6, render: gBassSaw },
  { id: "bassSquare", name: "SQR GRIND", category: "bass", color: COL_BASS, seconds: 0.55, render: gBassSquare },
  { id: "bassGlide", name: "GLIDE 808", category: "bass", color: COL_BASS, seconds: 0.95, render: gBassGlide },
  { id: "bassDetune", name: "DET SAW", category: "bass", color: COL_BASS, seconds: 0.95, render: gBassDetune },
  { id: "bassWobble", name: "WOBBLE", category: "bass", color: COL_BASS, seconds: 1.1, render: gBassWobble },

  { id: "melMinor", name: "MIN STAB", category: "melodic", color: COL_MEL, seconds: 1.0, render: gMelMinor },
  { id: "melMajor", name: "MAJ STAB", category: "melodic", color: COL_MEL, seconds: 1.0, render: gMelMajor },
  { id: "melPluck", name: "PLUCK ARP", category: "melodic", color: COL_MEL, seconds: 1.0, render: gMelPluck },
  { id: "melArpUp", name: "ARP UP", category: "melodic", color: COL_MEL, seconds: 1.0, render: gMelArpUp },
  { id: "melBell", name: "BELL", category: "melodic", color: COL_MEL, seconds: 1.6, render: gMelBell },
  { id: "melOrgan", name: "ORGAN", category: "melodic", color: COL_MEL, seconds: 0.8, render: gMelOrgan },
  { id: "melPad", name: "STR PAD", category: "melodic", color: COL_MEL, seconds: 2.2, render: gMelPad },

  { id: "fxSweepUp", name: "SWEEP UP", category: "fx", color: COL_FX, seconds: 2.2, render: gFxSweepUp },
  { id: "fxDown", name: "DOWNLIFT", category: "fx", color: COL_FX, seconds: 1.8, render: gFxDown },
  { id: "fxZap", name: "ZAP", category: "fx", color: COL_FX, seconds: 0.3, render: gFxZap },
  { id: "fxLaser", name: "LASER", category: "fx", color: COL_FX, seconds: 0.4, render: gFxLaser },
  { id: "fxVinyl", name: "VINYL STOP", category: "fx", color: COL_FX, seconds: 1.1, render: gFxVinyl },
  { id: "fxGate", name: "GATE HIT", category: "fx", color: COL_FX, seconds: 0.6, render: gFxGate },

  { id: "voxAh", name: "VOX AH", category: "vox", color: COL_VOX, seconds: 0.55, render: gVoxAh },
  { id: "voxOh", name: "VOX OH", category: "vox", color: COL_VOX, seconds: 0.55, render: gVoxOh },
  { id: "voxEh", name: "VOX EH", category: "vox", color: COL_VOX, seconds: 0.55, render: gVoxEh },
  { id: "voxOo", name: "VOX OO", category: "vox", color: COL_VOX, seconds: 0.55, render: gVoxOo },

  { id: "loop4x4", name: "LOOP 4X4", category: "loops", color: COL_LOOP, seconds: 0, render: loop4x4 },
  { id: "loopBreak", name: "LOOP BRK", category: "loops", color: COL_LOOP, seconds: 0, render: loopBreak },
  { id: "loopHalf", name: "LOOP HALF", category: "loops", color: COL_LOOP, seconds: 0, render: loopHalf },
  { id: "loopHouse", name: "LOOP HOUSE", category: "loops", color: COL_LOOP, seconds: 0, render: loopHouse },
];

function barSeconds(bpm: number): number {
  return (60 / bpm) * 4;
}

/**
 * Render the whole bank. Loop samples are cut to exactly one bar at `bpm`.
 * Resolves to an empty map when OfflineAudioContext is unavailable — callers
 * stay silent instead of crashing.
 */
export async function buildSynthBank(bpm = 124): Promise<Map<string, AudioBuffer>> {
  const bank = new Map<string, AudioBuffer>();
  if (typeof OfflineAudioContext === "undefined") return bank;
  const jobs = SYNTH_SPECS.map(async (spec) => {
    try {
      const seconds = spec.category === "loops" ? barSeconds(bpm) : spec.seconds;
      const ctx = new OfflineAudioContext(2, Math.max(1, Math.round(SR * seconds)), SR);
      spec.render(ctx, bpm);
      const buf = await ctx.startRendering();
      bank.set(spec.id, buf);
    } catch {
      // a single failed generator must not take down the bank
    }
  });
  await Promise.all(jobs);
  return bank;
}
