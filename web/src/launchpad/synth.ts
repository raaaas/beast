// Modern Electronic Club Synth Bank (Techno · Psytrance · Dark Psy / Psycho · Acid)
// Every sample is rendered offline in stereo 44.1 kHz Web Audio with layered
// transients, stereo unison, resonant filter envelopes, waveshaping saturation,
// FM synthesis, dub echo, and cavernous warehouse reverb — zero 80s Atari beeps.

import type { LPCategory, LPGenre } from "./types";

const SR = 44100;

export interface SynthSpec {
  id: string;
  /** display name, uppercase, <= 10 chars so it doubles as a pad label */
  name: string;
  category: LPCategory;
  genre: LPGenre;
  description: string;
  color: string;
  seconds: number;
  /** schedule all nodes; buildSynthBank() calls startRendering() */
  render: (ctx: OfflineAudioContext, bpm: number) => void;
}

const COL_KICK = "#ff6b2b";
const COL_SNARE = "#ff2e9a";
const COL_HAT = "#ffd21e";
const COL_PERC = "#7df53a";
const COL_BASS = "#b6ff3b";
const COL_MEL = "#22e4ff";
const COL_FX = "#9b6bff";
const COL_VOX = "#e2e8f0";
const COL_LOOP = "#ff3b4e";

// ---------- modern DSP building blocks ----------

function createStereoNoise(ctx: BaseAudioContext, dur: number, stereoSpread = 0.8): AudioBufferSourceNode {
  const len = Math.max(64, Math.ceil(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  for (let i = 0; i < len; i++) {
    const a = Math.random() * 2 - 1;
    const b = Math.random() * 2 - 1;
    L[i] = a;
    R[i] = a * (1 - stereoSpread) + b * stereoSpread;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

function makeReverbIR(ctx: BaseAudioContext, seconds: number, decay = 2.6, lpHz = 4200): AudioBuffer {
  const len = Math.max(64, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let prev = 0;
    const alpha = Math.min(0.98, Math.max(0.05, (2 * Math.PI * lpHz) / (ctx.sampleRate + 2 * Math.PI * lpHz)));
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      const white = (Math.random() * 2 - 1) * env;
      prev = prev + alpha * (white - prev);
      d[i] = prev;
    }
  }
  return buf;
}

function driveCurve(amount: number, asym = 0): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(n);
  const k = Math.max(0.05, amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const shifted = x + asym * 0.12 * (1 - x * x);
    curve[i] = Math.tanh(shifted * k) / norm;
  }
  return curve;
}

function softClipBus(ctx: BaseAudioContext, dest: AudioNode, drive = 2.2, asym = 0): GainNode {
  const input = ctx.createGain();
  const ws = ctx.createWaveShaper();
  ws.curve = driveCurve(drive, asym);
  ws.oversample = "2x";
  input.connect(ws);
  ws.connect(dest);
  return input;
}

function env(dest: AudioNode, t0: number, peak: number, a: number, d: number, hold = 0): GainNode {
  const g = dest.context.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, peak), t0 + Math.max(0.0008, a));
  if (hold > 0) g.gain.setValueAtTime(Math.max(0.0001, peak), t0 + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + Math.max(0.005, d));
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
  node.stop(t0 + dur + 0.06);
}

function panNode(ctx: BaseAudioContext, pan: number): StereoPannerNode {
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  return p;
}

function addStereoEcho(
  ctx: BaseAudioContext,
  source: AudioNode,
  dest: AudioNode,
  delayL: number,
  delayR: number,
  feedback = 0.42,
  wet = 0.45,
  lpHz = 3600,
): void {
  const dL = ctx.createDelay(2);
  const dR = ctx.createDelay(2);
  dL.delayTime.value = delayL;
  dR.delayTime.value = delayR;
  const fL = filt(ctx, "lowpass", lpHz, 0.7);
  const fR = filt(ctx, "lowpass", lpHz, 0.7);
  const fbL = ctx.createGain();
  const fbR = ctx.createGain();
  fbL.gain.value = feedback;
  fbR.gain.value = feedback;
  const pL = panNode(ctx, -0.78);
  const pR = panNode(ctx, 0.78);
  const w = ctx.createGain();
  w.gain.value = wet;

  source.connect(dL);
  source.connect(dR);
  dL.connect(fL);
  dR.connect(fR);
  fL.connect(pL);
  fR.connect(pR);
  pL.connect(w);
  pR.connect(w);
  w.connect(dest);
  // cross-coupled ping-pong feedback
  fL.connect(fbL);
  fbL.connect(dR);
  fR.connect(fbR);
  fbR.connect(dL);
}

function addReverb(
  ctx: BaseAudioContext,
  source: AudioNode,
  dest: AudioNode,
  seconds: number,
  wet: number,
  lpHz = 3200,
  hpHz = 120,
): void {
  const conv = ctx.createConvolver();
  conv.buffer = makeReverbIR(ctx, seconds, 2.4, lpHz);
  const hp = filt(ctx, "highpass", hpHz, 0.7);
  const g = ctx.createGain();
  g.gain.value = wet;
  source.connect(hp);
  hp.connect(conv);
  conv.connect(g);
  g.connect(dest);
}

// ---------- modern club drum synthesis ----------

/** Punchy modern club kick with 2-stage pitch sweep + click transient + saturation. */
function clubKick(
  dest: AudioNode,
  t0: number,
  opts: {
    fStart?: number;
    fMid?: number;
    fSub?: number;
    pitchMs?: number;
    dur?: number;
    click?: number;
    drive?: number;
    peak?: number;
  } = {},
): void {
  const ctx = dest.context;
  const fStart = opts.fStart ?? 380;
  const fMid = opts.fMid ?? 82;
  const fSub = opts.fSub ?? 46;
  const pitchS = (opts.pitchMs ?? 28) / 1000;
  const dur = opts.dur ?? 0.34;
  const peak = opts.peak ?? 0.96;

  const bus = softClipBus(ctx, dest, opts.drive ?? 2.4, 0.25);

  const body = osc(ctx, "sine", fStart);
  body.frequency.setValueAtTime(fStart, t0);
  body.frequency.exponentialRampToValueAtTime(fMid, t0 + pitchS);
  body.frequency.exponentialRampToValueAtTime(fSub, t0 + Math.min(dur * 0.65, 0.14));
  body.connect(env(bus, t0, peak, 0.0015, dur, 0.015));
  start(body, t0, dur + 0.05);

  // Subtle upper harmonic punch for club translation on small speakers
  const punch = osc(ctx, "triangle", fStart * 1.4);
  punch.frequency.setValueAtTime(fStart * 1.4, t0);
  punch.frequency.exponentialRampToValueAtTime(fSub * 2, t0 + pitchS * 1.3);
  const hp = filt(ctx, "highpass", 110, 0.7);
  punch.connect(hp);
  hp.connect(env(bus, t0, peak * 0.28, 0.001, 0.055));
  start(punch, t0, 0.08);

  if ((opts.click ?? 0.55) > 0) {
    const clickN = createStereoNoise(ctx, 0.03, 0.2);
    const bp = filt(ctx, "bandpass", 3400, 1.4);
    clickN.connect(bp);
    bp.connect(env(bus, t0, (opts.click ?? 0.55) * peak * 0.6, 0.0005, 0.012));
    start(clickN, t0, 0.03);
  }
}

/** Psytrance rolling 16th-note saw bass hit (tight phase-locked punch). */
function psyBassHit(
  dest: AudioNode,
  t0: number,
  freq: number,
  dur = 0.095,
  cutoffStart = 2400,
  cutoffEnd = 180,
  reso = 5.5,
  peak = 0.82,
): void {
  const ctx = dest.context;
  const bus = softClipBus(ctx, dest, 1.8, 0.15);
  const lp = filt(ctx, "lowpass", cutoffStart, reso);
  lp.frequency.setValueAtTime(cutoffStart, t0);
  lp.frequency.exponentialRampToValueAtTime(cutoffEnd, t0 + dur * 0.85);
  lp.connect(env(bus, t0, peak, 0.0015, dur));

  const saw = osc(ctx, "sawtooth", freq);
  saw.connect(lp);
  start(saw, t0, dur + 0.04);

  // Phase-tight sub fundamental
  const sub = osc(ctx, "sine", freq);
  sub.connect(env(bus, t0, peak * 0.55, 0.002, dur * 0.95));
  start(sub, t0, dur + 0.04);
}

function stereoNoiseHit(
  dest: AudioNode,
  t0: number,
  dur: number,
  type: BiquadFilterType,
  freq: number,
  q: number,
  peak: number,
  a = 0.0015,
  spread = 0.85,
): void {
  const ctx = dest.context;
  const n = createStereoNoise(ctx, dur + 0.05, spread);
  const f = filt(ctx, type, freq, q);
  n.connect(f);
  f.connect(env(dest, t0, peak, a, dur));
  start(n, t0, dur + 0.05);
}

function clap909(dest: AudioNode, t0: number, peak = 0.9, roomWet = 0.35): void {
  const ctx = dest.context;
  const bus = ctx.createGain();
  bus.connect(dest);
  if (roomWet > 0) addReverb(ctx, bus, dest, 0.55, roomWet, 4800, 350);
  const offsets = [0, 0.011, 0.023, 0.034];
  offsets.forEach((off, idx) => {
    const isTail = idx === offsets.length - 1;
    stereoNoiseHit(
      bus,
      t0 + off,
      isTail ? 0.19 : 0.022,
      "bandpass",
      isTail ? 1350 : 1650 + idx * 120,
      1.15,
      peak * (isTail ? 0.92 : 0.58),
      0.001,
      0.9,
    );
  });
}

function technoHat(dest: AudioNode, t0: number, dur: number, peak: number, open = false): void {
  const ctx = dest.context;
  const bus = ctx.createGain();
  bus.connect(dest);
  // Crisp filtered air + 909-inspired metallic FM shimmer
  stereoNoiseHit(bus, t0, dur, "highpass", open ? 6800 : 8800, 0.8, peak * 0.75, 0.0008, 0.8);
  const bp = filt(ctx, "bandpass", open ? 9600 : 11200, 1.8);
  bp.connect(env(bus, t0, peak * 0.38, 0.0008, dur * 0.85));
  for (const ratio of [1, 1.342, 1.618, 2.17, 2.89]) {
    const o = osc(ctx, "square", 3200 * ratio);
    o.connect(bp);
    start(o, t0, dur + 0.04);
  }
}

function psyFmSquelch(
  dest: AudioNode,
  t0: number,
  baseHz: number,
  dur: number,
  fmRatio = 2.5,
  fmIndex = 900,
  peak = 0.72,
): void {
  const ctx = dest.context;
  const dry = ctx.createGain();
  dry.connect(dest);
  addStereoEcho(ctx, dry, dest, 0.16, 0.24, 0.45, 0.52, 4200);

  const car = osc(ctx, "sawtooth", baseHz);
  const mod = osc(ctx, "sine", baseHz * fmRatio);
  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(fmIndex, t0);
  modGain.gain.exponentialRampToValueAtTime(40, t0 + dur * 0.7);
  mod.connect(modGain);
  modGain.connect(car.frequency);

  // Resonant acid-style bandpass sweep
  const bp = filt(ctx, "bandpass", baseHz * 1.4, 8.5);
  bp.frequency.setValueAtTime(baseHz * 1.2, t0);
  bp.frequency.exponentialRampToValueAtTime(baseHz * 9.5, t0 + dur * 0.25);
  bp.frequency.exponentialRampToValueAtTime(baseHz * 1.8, t0 + dur * 0.9);

  const shaper = softClipBus(ctx, dry, 2.8, 0.2);
  car.connect(bp);
  bp.connect(env(shaper, t0, peak, 0.004, dur));
  start(car, t0, dur + 0.06);
  start(mod, t0, dur + 0.06);
}

// ---------- 56 modern generators (ID-compatible with saved Launchpad layouts) ----------

// KICKS (7) -------------------------------------------------------------------

function gKickSub(ctx: OfflineAudioContext): void {
  // Berlin Techno Rumble Kick: tight punch + ducked low-passed warehouse reverb rumble
  clubKick(ctx.destination, 0, { fStart: 360, fMid: 78, fSub: 44, pitchMs: 26, dur: 0.34, click: 0.55, drive: 2.6 });
  const rumbleSend = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = makeReverbIR(ctx, 0.65, 2.0, 260);
  const lp = filt(ctx, "lowpass", 155, 1.4);
  const shaper = softClipBus(ctx, ctx.destination, 3.2, 0.1);
  const duck = ctx.createGain();
  duck.gain.setValueAtTime(0.01, 0);
  duck.gain.linearRampToValueAtTime(0.75, 0.14);
  duck.gain.exponentialRampToValueAtTime(0.001, 0.52);

  rumbleSend.connect(conv);
  conv.connect(lp);
  lp.connect(duck);
  duck.connect(shaper);
  clubKick(rumbleSend, 0, { fStart: 220, fMid: 65, fSub: 42, pitchMs: 30, dur: 0.25, click: 0.1, drive: 3.5, peak: 0.9 });
}

function gKickDstr(ctx: OfflineAudioContext): void {
  // Hard Industrial Techno Kick: brutal asymmetric drive + metallic room tail
  const bus = softClipBus(ctx, ctx.destination, 7.5, 0.45);
  clubKick(bus, 0, { fStart: 420, fMid: 92, fSub: 46, pitchMs: 24, dur: 0.36, click: 0.75, drive: 3.5, peak: 1.0 });
  addReverb(ctx, bus, ctx.destination, 0.4, 0.28, 1200, 180);
}

function gKick808(ctx: OfflineAudioContext): void {
  // Deep Sub-Boom Kick (modern club 808)
  clubKick(ctx.destination, 0, { fStart: 190, fMid: 62, fSub: 38, pitchMs: 38, dur: 0.85, click: 0.25, drive: 1.9, peak: 0.95 });
}

function gKickClick(ctx: OfflineAudioContext): void {
  // Psytrance Laser Kick: ultra-fast 145 BPM laser transient + focused 52Hz punch
  clubKick(ctx.destination, 0, { fStart: 1150, fMid: 98, fSub: 52, pitchMs: 14, dur: 0.2, click: 0.85, drive: 2.2, peak: 0.98 });
}

function gKickLofi(ctx: OfflineAudioContext): void {
  // Dark Forest / Psycho Kick: tight resonant dark sub + woody snap
  const lp = filt(ctx, "lowpass", 1800, 1.3);
  lp.connect(ctx.destination);
  clubKick(lp, 0, { fStart: 780, fMid: 85, fSub: 48, pitchMs: 16, dur: 0.26, click: 0.45, drive: 3.0, peak: 0.96 });
}

function gKickPunch(ctx: OfflineAudioContext): void {
  // Acid 909 Club Kick: crisp 909 attack + warm saturated thump
  clubKick(ctx.destination, 0, { fStart: 320, fMid: 86, fSub: 50, pitchMs: 22, dur: 0.26, click: 0.72, drive: 2.8, peak: 0.98 });
}

function gKickDeep(ctx: OfflineAudioContext): void {
  // Warehouse Sub Kick: seismic 36Hz low-end drop
  clubKick(ctx.destination, 0, { fStart: 240, fMid: 58, fSub: 36, pitchMs: 42, dur: 0.65, click: 0.35, drive: 1.8, peak: 1.0 });
}

// SNARES & CLAPS (7) ----------------------------------------------------------

function gSnareNoise(ctx: OfflineAudioContext): void {
  // Warehouse Techno Snare: snappy pitched body + stereo air + short metallic room
  const bus = softClipBus(ctx, ctx.destination, 2.4);
  const o = osc(ctx, "triangle", 260);
  o.frequency.exponentialRampToValueAtTime(145, 0.045);
  o.connect(env(bus, 0, 0.85, 0.001, 0.14));
  start(o, 0, 0.18);
  stereoNoiseHit(bus, 0, 0.21, "bandpass", 2400, 0.85, 0.92, 0.001, 0.9);
  addReverb(ctx, bus, ctx.destination, 0.55, 0.32, 4600, 320);
}

function gSnareTight(ctx: OfflineAudioContext): void {
  // Psytrance FM Zap Snare: futuristic laser snap + crisp noise
  const bus = softClipBus(ctx, ctx.destination, 2.2);
  const car = osc(ctx, "sine", 540);
  car.frequency.exponentialRampToValueAtTime(160, 0.06);
  const mod = osc(ctx, "sine", 920);
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(700, 0);
  mg.gain.exponentialRampToValueAtTime(20, 0.05);
  mod.connect(mg);
  mg.connect(car.frequency);
  car.connect(env(bus, 0, 0.9, 0.001, 0.1));
  start(car, 0, 0.14);
  start(mod, 0, 0.14);
  stereoNoiseHit(bus, 0, 0.11, "highpass", 2800, 0.9, 0.72, 0.001, 0.9);
}

function gSnareFat(ctx: OfflineAudioContext): void {
  // Industrial Clang Snare: detuned metallic FM + heavy hall tail
  const bus = softClipBus(ctx, ctx.destination, 4.2, 0.3);
  for (const hz of [188, 293, 467]) {
    const o = osc(ctx, "sawtooth", hz);
    o.frequency.exponentialRampToValueAtTime(hz * 0.72, 0.16);
    o.connect(env(bus, 0, 0.34, 0.001, 0.2));
    start(o, 0, 0.24);
  }
  stereoNoiseHit(bus, 0, 0.28, "bandpass", 1700, 0.9, 0.85, 0.001, 0.95);
  addReverb(ctx, bus, ctx.destination, 0.7, 0.38, 3400, 260);
}

function gSnareRim(ctx: OfflineAudioContext): void {
  // Techno 909 Rimshot: resonant woody punch + stereo click
  const bus = softClipBus(ctx, ctx.destination, 2.5);
  const bp = filt(ctx, "bandpass", 1680, 5.2);
  bp.connect(env(bus, 0, 0.95, 0.0008, 0.042));
  for (const hz of [460, 1680]) {
    const o = osc(ctx, "triangle", hz);
    o.connect(bp);
    start(o, 0, 0.06);
  }
  stereoNoiseHit(bus, 0, 0.025, "highpass", 4200, 0.8, 0.45, 0.0005, 0.7);
}

function gSnareClap(ctx: OfflineAudioContext): void {
  // Stereo 909 Warehouse Clap
  clap909(ctx.destination, 0, 0.95, 0.4);
}

function gSnareSide(ctx: OfflineAudioContext): void {
  // Minimal Glitch Snap
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  const o = osc(ctx, "sine", 2400);
  o.frequency.exponentialRampToValueAtTime(720, 0.022);
  o.connect(env(bus, 0, 0.85, 0.0006, 0.032));
  start(o, 0, 0.05);
  stereoNoiseHit(bus, 0, 0.024, "bandpass", 5200, 2.4, 0.55, 0.0005, 0.9);
}

function gSnareBrk(ctx: OfflineAudioContext): void {
  // Acid Break Snare: punchy 909 body + saturated crunch
  const bus = softClipBus(ctx, ctx.destination, 3.0);
  const o = osc(ctx, "sine", 210);
  o.frequency.exponentialRampToValueAtTime(132, 0.05);
  o.connect(env(bus, 0, 0.88, 0.001, 0.17));
  start(o, 0, 0.22);
  stereoNoiseHit(bus, 0, 0.22, "bandpass", 2100, 0.75, 0.86, 0.001, 0.85);
}

// HATS & CYMBALS (7) ----------------------------------------------------------

function gHatCls(ctx: OfflineAudioContext): void {
  technoHat(ctx.destination, 0, 0.048, 0.85, false);
}

function gHatOpen(ctx: OfflineAudioContext): void {
  technoHat(ctx.destination, 0, 0.34, 0.78, true);
}

function gHatMetal(ctx: OfflineAudioContext): void {
  // Industrial Metallic Hat: resonant comb-like shimmer
  const bus = softClipBus(ctx, ctx.destination, 2.5);
  technoHat(bus, 0, 0.14, 0.85, true);
  addReverb(ctx, bus, ctx.destination, 0.28, 0.25, 9500, 2200);
}

function gHatShaker(ctx: OfflineAudioContext): void {
  // 16th Shuffle Stereo Shaker
  stereoNoiseHit(ctx.destination, 0, 0.075, "bandpass", 7400, 1.8, 0.72, 0.014, 0.95);
  stereoNoiseHit(ctx.destination, 0.065, 0.055, "bandpass", 8600, 2.2, 0.45, 0.008, 0.95);
}

function gHatRide(ctx: OfflineAudioContext): void {
  // Driving Techno 909 Ride
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  technoHat(bus, 0, 0.62, 0.62, true);
  const bell = osc(ctx, "sine", 4186);
  bell.connect(env(bus, 0, 0.22, 0.001, 0.48));
  start(bell, 0, 0.55);
}

function gHatChime(ctx: OfflineAudioContext): void {
  // Psychedelic Metallic Ping (with stereo dub echo)
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.18, 0.27, 0.42, 0.55, 6500);
  for (const [hz, amp] of [[2489, 0.48], [3729, 0.32], [5840, 0.2]] as const) {
    const o = osc(ctx, "sine", hz);
    o.connect(env(dry, 0, amp, 0.001, 0.42));
    start(o, 0, 0.5);
  }
}

function gHatTick(ctx: OfflineAudioContext): void {
  // Ultra-Tight Psy 16th Tick
  technoHat(ctx.destination, 0, 0.022, 0.82, false);
}

// PERC (7) --------------------------------------------------------------------

function tomSynth(ctx: OfflineAudioContext, f0: number, f1: number, dur: number, drive = 2.0): void {
  const bus = softClipBus(ctx, ctx.destination, drive);
  const o = osc(ctx, "sine", f0);
  o.frequency.setValueAtTime(f0, 0);
  o.frequency.exponentialRampToValueAtTime(f1, dur * 0.45);
  o.connect(env(bus, 0, 0.92, 0.002, dur));
  start(o, 0, dur + 0.05);
  const click = osc(ctx, "triangle", f0 * 2.1);
  click.frequency.exponentialRampToValueAtTime(f1 * 1.5, 0.02);
  click.connect(env(bus, 0, 0.35, 0.001, 0.03));
  start(click, 0, 0.05);
}

function gTomLow(ctx: OfflineAudioContext): void {
  tomSynth(ctx, 145, 72, 0.38, 2.4);
}

function gTomMid(ctx: OfflineAudioContext): void {
  tomSynth(ctx, 210, 118, 0.28, 2.2);
}

function gTomHigh(ctx: OfflineAudioContext): void {
  tomSynth(ctx, 310, 172, 0.22, 2.0);
}

function gCowbell(ctx: OfflineAudioContext): void {
  // Dark Techno FM Metal Perc (replaces cheesy 80s cowbell)
  const bus = softClipBus(ctx, ctx.destination, 2.8);
  const bp = filt(ctx, "bandpass", 1120, 3.2);
  bp.connect(env(bus, 0, 0.88, 0.001, 0.22));
  const car = osc(ctx, "square", 587);
  const mod = osc(ctx, "sine", 845);
  const mg = ctx.createGain();
  mg.gain.value = 420;
  mod.connect(mg);
  mg.connect(car.frequency);
  car.connect(bp);
  start(car, 0, 0.28);
  start(mod, 0, 0.28);
  addReverb(ctx, bus, ctx.destination, 0.45, 0.28, 3800, 400);
}

function gConga(ctx: OfflineAudioContext): void {
  // Tribal Techno Resonant Perc
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  addStereoEcho(ctx, bus, ctx.destination, 0.14, 0.21, 0.32, 0.35, 3200);
  const o = osc(ctx, "sine", 340);
  o.frequency.exponentialRampToValueAtTime(195, 0.09);
  o.connect(env(bus, 0, 0.9, 0.0015, 0.19));
  start(o, 0, 0.24);
}

function gWoodblock(ctx: OfflineAudioContext): void {
  // Psy Forest FM Wood Pluck
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.12, 0.18, 0.35, 0.42, 4800);
  const car = osc(ctx, "sine", 1480);
  car.frequency.exponentialRampToValueAtTime(860, 0.035);
  const mod = osc(ctx, "sine", 2960);
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(1200, 0);
  mg.gain.exponentialRampToValueAtTime(10, 0.03);
  mod.connect(mg);
  mg.connect(car.frequency);
  car.connect(env(dry, 0, 0.88, 0.001, 0.065));
  start(car, 0, 0.1);
  start(mod, 0, 0.1);
}

function gClave(ctx: OfflineAudioContext): void {
  // Minimal Acid Rim Ping
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.15, 0.22, 0.38, 0.45, 5200);
  const o = osc(ctx, "sine", 2240);
  o.connect(env(dry, 0, 0.78, 0.0008, 0.042));
  start(o, 0, 0.07);
}

// BASS & ACID 303 (7) ---------------------------------------------------------

function gBassSubC1(ctx: OfflineAudioContext): void {
  // Seismic Sub Drop (F1 -> C1 glide + warm harmonic saturation)
  const bus = softClipBus(ctx, ctx.destination, 1.8);
  const o = osc(ctx, "sine", 43.65);
  o.frequency.exponentialRampToValueAtTime(32.7, 0.65);
  o.connect(env(bus, 0, 0.96, 0.006, 1.25));
  start(o, 0, 1.35);
}

function gBassSubC2(ctx: OfflineAudioContext): void {
  // Rolling Psytrance K-B-B-B 16th Phrase (1 beat rolling burst in F1)
  const step = 60 / 142 / 4; // ~105ms 16th note
  psyBassHit(ctx.destination, step * 0, 43.65, step * 0.92, 2200, 170, 5.2, 0.78);
  psyBassHit(ctx.destination, step * 1, 43.65, step * 0.92, 2600, 170, 6.2, 0.88);
  psyBassHit(ctx.destination, step * 2, 43.65, step * 0.92, 3200, 190, 7.2, 0.95);
  psyBassHit(ctx.destination, step * 3, 46.25, step * 0.95, 2900, 180, 6.5, 0.84);
}

function gBassSaw(ctx: OfflineAudioContext): void {
  // Acid TB-303 Squelch Hit (high resonance diode-clipped filter envelope)
  const bus = softClipBus(ctx, ctx.destination, 4.6, 0.38);
  const lp = filt(ctx, "lowpass", 3400, 14.5);
  lp.frequency.setValueAtTime(3600, 0);
  lp.frequency.exponentialRampToValueAtTime(210, 0.28);
  lp.connect(env(bus, 0, 0.86, 0.003, 0.36));
  const o = osc(ctx, "sawtooth", 55);
  o.frequency.setValueAtTime(55, 0);
  o.frequency.exponentialRampToValueAtTime(73.42, 0.08);
  o.connect(lp);
  start(o, 0, 0.45);
}

function gBassSquare(ctx: OfflineAudioContext): void {
  // Dark Psy FM Growl Bass
  const bus = softClipBus(ctx, ctx.destination, 3.8, 0.25);
  const car = osc(ctx, "sawtooth", 55);
  const mod = osc(ctx, "sine", 110);
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(380, 0);
  mg.gain.exponentialRampToValueAtTime(35, 0.35);
  mod.connect(mg);
  mg.connect(car.frequency);
  const lp = filt(ctx, "lowpass", 1800, 7.5);
  lp.frequency.exponentialRampToValueAtTime(160, 0.38);
  car.connect(lp);
  lp.connect(env(bus, 0, 0.86, 0.004, 0.42));
  start(car, 0, 0.5);
  start(mod, 0, 0.5);
}

function gBassGlide(ctx: OfflineAudioContext): void {
  // Berlin Techno Sub Glide
  const bus = softClipBus(ctx, ctx.destination, 2.2);
  const lp = filt(ctx, "lowpass", 340, 2.5);
  lp.connect(env(bus, 0, 0.94, 0.008, 0.72));
  const o1 = osc(ctx, "sawtooth", 87.31);
  o1.frequency.exponentialRampToValueAtTime(43.65, 0.28);
  const o2 = osc(ctx, "sine", 87.31);
  o2.frequency.exponentialRampToValueAtTime(43.65, 0.28);
  o1.connect(lp);
  o2.connect(lp);
  start(o1, 0, 0.82);
  start(o2, 0, 0.82);
}

function gBassDetune(ctx: OfflineAudioContext): void {
  // Dark Stereo Reese Bass (5-voice stereo detuned unison + warm sub)
  const bus = softClipBus(ctx, ctx.destination, 2.4);
  const lp = filt(ctx, "lowpass", 880, 2.2);
  lp.frequency.setValueAtTime(320, 0);
  lp.frequency.linearRampToValueAtTime(980, 0.32);
  lp.frequency.exponentialRampToValueAtTime(240, 0.88);
  lp.connect(env(bus, 0, 0.82, 0.02, 0.85));

  const detunes = [-18, -7, 0, 7, 18];
  detunes.forEach((cents, idx) => {
    const o = osc(ctx, "sawtooth", 43.65);
    o.detune.value = cents;
    const p = panNode(ctx, ((idx / (detunes.length - 1)) * 2 - 1) * 0.7);
    o.connect(p);
    p.connect(lp);
    start(o, 0, 0.95);
  });
  const sub = osc(ctx, "sine", 43.65);
  sub.connect(env(bus, 0, 0.65, 0.015, 0.86));
  start(sub, 0, 0.95);
}

function gBassWobble(ctx: OfflineAudioContext): void {
  // Psycho Filter-Sweep Acid Wobble
  const bus = softClipBus(ctx, ctx.destination, 4.0, 0.3);
  const lp = filt(ctx, "lowpass", 240, 9.5);
  const lfo = osc(ctx, "sine", 6.5);
  const depth = ctx.createGain();
  depth.gain.value = 1150;
  lfo.connect(depth);
  depth.connect(lp.frequency);
  lp.frequency.value = 1280;
  lp.connect(env(bus, 0, 0.82, 0.01, 0.92));
  const o = osc(ctx, "sawtooth", 49);
  o.connect(lp);
  start(o, 0, 1.05);
  start(lfo, 0, 1.05);
}

// MELODIC, PSY LEADS & STABS (7) ----------------------------------------------

function dubTechnoStab(ctx: OfflineAudioContext, freqs: number[], cutoffStart = 2800): void {
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.19, 0.29, 0.52, 0.6, 2600);
  addReverb(ctx, dry, ctx.destination, 1.1, 0.35, 3200, 240);

  const lp = filt(ctx, "lowpass", cutoffStart, 3.2);
  lp.frequency.setValueAtTime(cutoffStart, 0);
  lp.frequency.exponentialRampToValueAtTime(280, 0.24);
  lp.connect(env(dry, 0, 0.45, 0.004, 0.32));

  freqs.forEach((f, idx) => {
    for (const det of [-9, 9]) {
      const o = osc(ctx, "sawtooth", f);
      o.detune.value = det;
      const p = panNode(ctx, (idx % 2 === 0 ? -0.45 : 0.45) + (det > 0 ? 0.2 : -0.2));
      o.connect(p);
      p.connect(lp);
      start(o, 0, 0.5);
    }
  });
}

function gMelMinor(ctx: OfflineAudioContext): void {
  // Dub Techno Minor-9th Chord Stab (Fm9)
  dubTechnoStab(ctx, [174.61, 207.65, 261.63, 311.13, 392.0], 3200);
}

function gMelMajor(ctx: OfflineAudioContext): void {
  // Psytrance FM Acid Squelch Lead
  psyFmSquelch(ctx.destination, 0, 174.61, 0.42, 3.0, 1400, 0.76);
}

function gMelPluck(ctx: OfflineAudioContext): void {
  // Goa / Phrygian Dominant Psy Arp
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.16, 0.24, 0.45, 0.5, 4200);
  const notes = [174.61, 185.0, 220.0, 261.63, 277.18, 349.23]; // F Phrygian Dominant
  notes.forEach((f, i) => {
    const t = i * 0.095;
    const lp = filt(ctx, "lowpass", 4200, 5.5);
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(380, t + 0.14);
    lp.connect(env(dry, t, 0.52, 0.002, 0.16));
    const o = osc(ctx, "sawtooth", f);
    o.connect(lp);
    start(o, t, 0.22);
  });
}

function gMelArpUp(ctx: OfflineAudioContext): void {
  // Hypnotic Techno 16th Acid Sequence
  const dry = softClipBus(ctx, ctx.destination, 2.6);
  addStereoEcho(ctx, dry, ctx.destination, 0.16, 0.24, 0.42, 0.45, 3400);
  const notes = [174.61, 207.65, 261.63, 349.23, 277.18, 261.63];
  notes.forEach((f, i) => {
    const t = i * 0.105;
    const lp = filt(ctx, "lowpass", 3000 + i * 320, 8.0);
    lp.frequency.exponentialRampToValueAtTime(320, t + 0.12);
    lp.connect(env(dry, t, 0.48, 0.002, 0.13));
    const o = osc(ctx, "square", f);
    o.connect(lp);
    start(o, t, 0.18);
  });
}

function gMelBell(ctx: OfflineAudioContext): void {
  // Dark Psycho FM Bell Drone
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.35, 0.55, 5200, 250);
  const car = osc(ctx, "sine", 523.25);
  const mod = osc(ctx, "sine", 523.25 * 2.414);
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(950, 0);
  mg.gain.exponentialRampToValueAtTime(30, 0.85);
  mod.connect(mg);
  mg.connect(car.frequency);
  car.connect(env(dry, 0, 0.58, 0.003, 1.15));
  start(car, 0, 1.3);
  start(mod, 0, 1.3);
}

function gMelOrgan(ctx: OfflineAudioContext): void {
  // Rave Hoov / Acid Chord Stab
  dubTechnoStab(ctx, [220, 261.63, 329.63, 440], 4600);
}

function gMelPad(ctx: OfflineAudioContext): void {
  // Dark Psychedelic Atmos Drone Pad (stereo detuned + slow bandpass sweep + cavern reverb)
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.8, 0.6, 3600, 180);

  const bp = filt(ctx, "lowpass", 520, 2.8);
  bp.frequency.setValueAtTime(320, 0);
  bp.frequency.exponentialRampToValueAtTime(2200, 1.1);
  bp.frequency.exponentialRampToValueAtTime(480, 2.0);
  bp.connect(env(dry, 0, 0.42, 0.28, 1.75));

  const chord = [87.31, 130.81, 174.61, 185.0, 261.63]; // Dark F Phrygian cluster
  chord.forEach((f, i) => {
    const o = osc(ctx, "sawtooth", f);
    o.detune.value = (i - 2) * 11;
    const p = panNode(ctx, ((i / (chord.length - 1)) * 2 - 1) * 0.85);
    o.connect(p);
    p.connect(bp);
    start(o, 0, 2.15);
  });
}

// FX & RISERS (6) -------------------------------------------------------------

function gFxSweepUp(ctx: OfflineAudioContext): void {
  // Warehouse Tension Riser (filtered stereo noise + rising pitch drone)
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.0, 0.4, 7000, 250);

  const n = createStereoNoise(ctx, 2.1, 0.95);
  const bp = filt(ctx, "bandpass", 180, 4.5);
  bp.frequency.setValueAtTime(180, 0);
  bp.frequency.exponentialRampToValueAtTime(9800, 1.95);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, 0);
  g.gain.exponentialRampToValueAtTime(0.85, 1.92);
  g.gain.exponentialRampToValueAtTime(0.0001, 2.08);
  n.connect(bp);
  bp.connect(g);
  g.connect(dry);
  start(n, 0, 2.1);

  const tone = osc(ctx, "sawtooth", 110);
  tone.frequency.exponentialRampToValueAtTime(880, 1.95);
  const lp = filt(ctx, "lowpass", 2400, 3);
  tone.connect(lp);
  lp.connect(env(dry, 0, 0.35, 1.7, 0.25));
  start(tone, 0, 2.1);
}

function gFxDown(ctx: OfflineAudioContext): void {
  // Seismic Sub Impact + Dark Downlifter
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.4, 0.5, 4500, 120);

  clubKick(dry, 0, { fStart: 180, fMid: 52, fSub: 32, pitchMs: 45, dur: 0.7, click: 0.3, drive: 2.5, peak: 0.9 });
  const n = createStereoNoise(ctx, 1.65, 0.95);
  const bp = filt(ctx, "bandpass", 7500, 2.5);
  bp.frequency.exponentialRampToValueAtTime(140, 1.5);
  n.connect(bp);
  bp.connect(env(dry, 0, 0.72, 0.015, 1.55));
  start(n, 0, 1.65);
}

function gFxZap(ctx: OfflineAudioContext): void {
  // Psytrance Laser Grid Zap
  psyFmSquelch(ctx.destination, 0, 420, 0.22, 4.2, 2600, 0.8);
}

function gFxLaser(ctx: OfflineAudioContext): void {
  // Dark Psycho Triple FM Glitch
  psyFmSquelch(ctx.destination, 0, 580, 0.11, 3.7, 2200, 0.72);
  psyFmSquelch(ctx.destination, 0.11, 390, 0.11, 5.1, 2800, 0.76);
  psyFmSquelch(ctx.destination, 0.22, 740, 0.12, 2.9, 1900, 0.68);
}

function gFxVinyl(ctx: OfflineAudioContext): void {
  // Tape Brake Power-Down
  const bus = softClipBus(ctx, ctx.destination, 3.0);
  const lp = filt(ctx, "lowpass", 2800, 2.0);
  lp.frequency.exponentialRampToValueAtTime(120, 0.9);
  lp.connect(env(bus, 0, 0.8, 0.008, 0.95));
  for (const hz of [174.61, 261.63, 349.23]) {
    const o = osc(ctx, "sawtooth", hz);
    o.frequency.exponentialRampToValueAtTime(18, 0.88);
    o.connect(lp);
    start(o, 0, 1.0);
  }
}

function gFxGate(ctx: OfflineAudioContext): void {
  // Trance Gated Stereo Noise Chop
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, 0.14, 0.21, 0.38, 0.45, 4800);
  const n = createStereoNoise(ctx, 0.56, 0.95);
  const bp = filt(ctx, "bandpass", 3200, 2.2);
  const gate = ctx.createGain();
  gate.gain.value = 0.5;
  const lfo = osc(ctx, "square", 14);
  const depth = ctx.createGain();
  depth.gain.value = 0.5;
  lfo.connect(depth);
  depth.connect(gate.gain);
  n.connect(bp);
  bp.connect(gate);
  gate.connect(env(dry, 0, 0.78, 0.002, 0.5));
  start(n, 0, 0.56);
  start(lfo, 0, 0.56);
}

// VOX & FORMANT STABS (4) -----------------------------------------------------

function modernVox(ctx: OfflineAudioContext, f1: number, f2: number, f3: number, pitch = 174.61): void {
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.1, 0.48, 4200, 260);
  addStereoEcho(ctx, dry, ctx.destination, 0.18, 0.27, 0.38, 0.35, 3600);

  const e = env(dry, 0, 0.72, 0.025, 0.44);
  for (const det of [-8, 0, 8]) {
    const o = osc(ctx, "sawtooth", pitch);
    o.detune.value = det;
    for (const [f, q, level] of [[f1, 11, 1.0], [f2, 13, 0.65], [f3, 15, 0.35]] as const) {
      const bp = filt(ctx, "bandpass", f, q);
      const g = ctx.createGain();
      g.gain.value = level * 0.38;
      const p = panNode(ctx, det * 0.07);
      o.connect(bp);
      bp.connect(g);
      g.connect(p);
      p.connect(e);
    }
    start(o, 0, 0.55);
  }
}

function gVoxAh(ctx: OfflineAudioContext): void {
  modernVox(ctx, 730, 1090, 2440, 174.61);
}

function gVoxOh(ctx: OfflineAudioContext): void {
  modernVox(ctx, 430, 820, 2380, 146.83);
}

function gVoxEh(ctx: OfflineAudioContext): void {
  modernVox(ctx, 530, 1840, 2480, 220.0);
}

function gVoxOo(ctx: OfflineAudioContext): void {
  modernVox(ctx, 310, 870, 2240, 130.81);
}

// MODERN BPM-SYNCED CLUB LOOPS (6) --------------------------------------------

function loop4x4(ctx: OfflineAudioContext, bpm: number): void {
  // Peak-Time Berlin Techno Loop (kick + rumble + offbeat 909 hats + clap)
  const spb = 60 / bpm;
  const dest = ctx.destination;
  for (let i = 0; i < 4; i++) {
    const t = i * spb;
    clubKick(dest, t, { fStart: 360, fMid: 78, fSub: 44, pitchMs: 24, dur: 0.28, click: 0.55, drive: 2.6, peak: 0.92 });
    // Rolling sub rumble on offbeats
    psyBassHit(dest, t + spb * 0.5, 43.65, spb * 0.45, 240, 95, 2.2, 0.52);
    technoHat(dest, t + spb * 0.5, 0.14, 0.48, true);
    technoHat(dest, t + spb * 0.25, 0.032, 0.25, false);
    technoHat(dest, t + spb * 0.75, 0.032, 0.28, false);
  }
  clap909(dest, spb, 0.65, 0.22);
  clap909(dest, 3 * spb, 0.65, 0.22);
}

function loopBreak(ctx: OfflineAudioContext, bpm: number): void {
  // Full-On Psytrance Loop (laser kick + 16th K-B-B-B rolling bass + crisp psy hats)
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const dest = ctx.destination;
  for (let beat = 0; beat < 4; beat++) {
    const t = beat * spb;
    clubKick(dest, t, { fStart: 1100, fMid: 96, fSub: 52, pitchMs: 13, dur: 0.18, click: 0.85, drive: 2.2, peak: 0.94 });
    // Classic Psytrance K-B-B-B 16th bass
    psyBassHit(dest, t + s16 * 1, 43.65, s16 * 0.88, 2200, 175, 5.5, 0.72);
    psyBassHit(dest, t + s16 * 2, 43.65, s16 * 0.88, 2800, 185, 6.2, 0.82);
    psyBassHit(dest, t + s16 * 3, beat === 3 ? 46.25 : 43.65, s16 * 0.88, 2500, 180, 5.8, 0.78);
    technoHat(dest, t + s16 * 2, 0.08, 0.42, true);
    technoHat(dest, t + s16 * 1, 0.02, 0.2, false);
    technoHat(dest, t + s16 * 3, 0.02, 0.22, false);
  }
  clap909(dest, spb, 0.55, 0.18);
  clap909(dest, 3 * spb, 0.55, 0.18);
}

function loopHalf(ctx: OfflineAudioContext, bpm: number): void {
  // Dark Psy / Forest Groove (punchy kick + rolling bass + FM squelch stabs)
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const dest = ctx.destination;
  for (let beat = 0; beat < 4; beat++) {
    const t = beat * spb;
    clubKick(dest, t, { fStart: 920, fMid: 88, fSub: 48, pitchMs: 14, dur: 0.19, click: 0.72, drive: 3.1, peak: 0.94 });
    psyBassHit(dest, t + s16 * 1, 41.2, s16 * 0.86, 1800, 150, 6.5, 0.74);
    psyBassHit(dest, t + s16 * 2, 41.2, s16 * 0.86, 2200, 160, 7.0, 0.8);
    psyBassHit(dest, t + s16 * 3, 43.65, s16 * 0.86, 2000, 155, 6.5, 0.74);
    technoHat(dest, t + s16 * 2, 0.045, 0.32, false);
  }
  psyFmSquelch(dest, spb * 1.5, 220, s16 * 2.2, 3.2, 1600, 0.46);
  psyFmSquelch(dest, spb * 3.25, 246.94, s16 * 2.0, 4.1, 1900, 0.44);
}

function loopHouse(ctx: OfflineAudioContext, bpm: number): void {
  // Acid 303 Warehouse Loop (driving 909 + resonant 303 bass riff + open hats)
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const dest = ctx.destination;
  const riff = [55, 55, 65.41, 55, 73.42, 55, 82.41, 65.41];
  for (let i = 0; i < 4; i++) {
    const t = i * spb;
    clubKick(dest, t, { fStart: 320, fMid: 82, fSub: 46, pitchMs: 22, dur: 0.25, click: 0.65, drive: 2.8, peak: 0.92 });
    technoHat(dest, t + spb * 0.5, 0.13, 0.48, true);
  }
  clap909(dest, spb, 0.62, 0.25);
  clap909(dest, 3 * spb, 0.62, 0.25);
  riff.forEach((hz, idx) => {
    const t = idx * s16 * 2;
    const accent = idx % 3 === 0;
    psyBassHit(dest, t, hz, s16 * 1.4, accent ? 3800 : 1900, 210, accent ? 13 : 8, accent ? 0.62 : 0.48);
  });
}

function loopIndustrial(ctx: OfflineAudioContext, bpm: number): void {
  // Hard Industrial Warehouse Loop
  const spb = 60 / bpm;
  const dest = ctx.destination;
  const bus = softClipBus(ctx, dest, 3.6, 0.25);
  for (let i = 0; i < 4; i++) {
    const t = i * spb;
    clubKick(bus, t, { fStart: 420, fMid: 90, fSub: 46, pitchMs: 20, dur: 0.28, click: 0.8, drive: 4.5, peak: 0.95 });
    technoHat(bus, t + spb * 0.5, 0.16, 0.52, true);
    technoHat(bus, t + spb * 0.75, 0.04, 0.35, false);
  }
  clap909(bus, spb, 0.75, 0.35);
  clap909(bus, 3 * spb, 0.75, 0.35);
}

function loopHypno(ctx: OfflineAudioContext, bpm: number): void {
  // Hypnotic Dub Techno Groove
  const spb = 60 / bpm;
  const dest = ctx.destination;
  for (let i = 0; i < 4; i++) {
    const t = i * spb;
    clubKick(dest, t, { fStart: 280, fMid: 72, fSub: 42, pitchMs: 28, dur: 0.3, click: 0.45, drive: 2.0, peak: 0.9 });
    technoHat(dest, t + spb * 0.5, 0.11, 0.38, true);
  }
  // Hypnotic offbeat minor stab hits
  const dry = ctx.createGain();
  dry.connect(dest);
  addStereoEcho(ctx, dry, dest, spb * 0.75, spb * 0.5, 0.48, 0.55, 2200);
  for (const beatPos of [0.75, 2.25]) {
    const t = beatPos * spb;
    const lp = filt(ctx, "lowpass", 2400, 3.5);
    lp.frequency.exponentialRampToValueAtTime(320, t + 0.18);
    lp.connect(env(dry, t, 0.36, 0.004, 0.2));
    for (const f of [174.61, 207.65, 261.63, 311.13]) {
      const o = osc(ctx, "sawtooth", f);
      o.connect(lp);
      start(o, t, 0.24);
    }
  }
}

// SOLAR HORIZON (PSY 2026 · 140 BPM · F# PHRYGIAN DOMINANT) STEM LOOPS (12) ----

function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function shKickLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  for (let i = 0; i < 4; i++) {
    clubKick(ctx.destination, i * spb, {
      fStart: 1050,
      fMid: 92,
      fSub: 46.25, // F#1 tuned psy kick
      pitchMs: 14,
      dur: 0.19,
      click: 0.84,
      drive: 2.3,
      peak: 0.96,
    });
  }
}

function shHatsLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  for (let beat = 0; beat < 4; beat++) {
    const t = beat * spb;
    technoHat(ctx.destination, t + s16 * 1, 0.025, 0.32, false);
    technoHat(ctx.destination, t + s16 * 2, 0.11, 0.56, true);
    technoHat(ctx.destination, t + s16 * 3, 0.028, 0.38, false);
  }
  clap909(ctx.destination, spb, 0.68, 0.22);
  clap909(ctx.destination, 3 * spb, 0.72, 0.22);
}

function shSnareRollLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const bus = softClipBus(ctx, ctx.destination, 2.4);
  const hits = [0, 2, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15];
  hits.forEach((step, idx) => {
    const t = step * s16;
    const intensity = 0.42 + (idx / (hits.length - 1)) * 0.56;
    const o = osc(ctx, "triangle", 250 + idx * 14);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.045);
    o.connect(env(bus, t, intensity * 0.72, 0.001, 0.09));
    start(o, t, 0.11);
    stereoNoiseHit(bus, t, 0.095, "bandpass", 1900 + idx * 180, 0.9, intensity * 0.85, 0.001, 0.85);
  });
}

function shClimaxRideLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  for (let beat = 0; beat < 4; beat++) {
    const t = beat * spb;
    technoHat(ctx.destination, t + spb * 0.5, 0.24, 0.56, true);
    const bell = osc(ctx, "sine", 4186);
    bell.connect(env(ctx.destination, t + spb * 0.5, 0.14, 0.001, 0.22));
    start(bell, t + spb * 0.5, 0.26);
  }
  // Turnaround tom cascade on beat 4
  const toms = [
    [2.5, 220, 115],
    [2.75, 195, 102],
    [3.25, 165, 86],
    [3.5, 145, 74],
  ] as const;
  for (const [b, f0, f1] of toms) {
    const t = b * spb;
    const o = osc(ctx, "sine", f0);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + 0.12);
    o.connect(env(ctx.destination, t, 0.72, 0.002, s16 * 1.4));
    start(o, t, 0.18);
  }
}

function shBassBuildLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const notes = [42, 42, 42, 42, 42, 42, 42, 43, 42, 42, 46, 49]; // F#1 Phrygian sweep
  let idx = 0;
  for (let beat = 0; beat < 4; beat++) {
    for (let sub = 1; sub <= 3; sub++) {
      const t = beat * spb + sub * s16;
      const frac = idx / (notes.length - 1);
      const cutoff = 520 + frac * 2600;
      const midi = notes[idx] ?? 42;
      psyBassHit(ctx.destination, t, midiHz(midi), s16 * 0.88, cutoff, 150, 5.2 + frac * 2.5, 0.68 + frac * 0.24);
      idx++;
    }
  }
}

function shBassDropLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  // Rolling K-B-B-B F#1 bassline from Solar Horizon Drop A
  const phrase: Array<[number, number, number]> = [
    [0.25, 42, 0.82], [0.5, 42, 0.96], [0.75, 42, 0.86],
    [1.25, 42, 0.82], [1.5, 42, 0.96], [1.75, 42, 0.86],
    [2.25, 42, 0.84], [2.5, 43, 1.0], [2.75, 42, 0.88],
    [3.25, 42, 0.84], [3.5, 46, 0.98], [3.75, 49, 0.94],
  ];
  for (const [b, midi, peak] of phrase) {
    psyBassHit(ctx.destination, b * spb, midiHz(midi), s16 * 0.9, 2800, 175, 5.8, peak * 0.86);
  }
}

function shAcid303Loop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const dry = softClipBus(ctx, ctx.destination, 3.6, 0.3);
  addStereoEcho(ctx, dry, ctx.destination, spb * 0.75, spb * 0.5, 0.42, 0.42, 4200);
  // 303 Phrygian Acid Line (F#3, G3, A#3, C#4, D4)
  const notes: Array<[number, number, number]> = [
    [0, 54, 1800], [0.5, 55, 2400], [1, 58, 3000], [1.75, 61, 3600],
    [2.5, 58, 2600], [3, 55, 3100], [3.5, 54, 3800],
  ];
  notes.forEach(([b, midi, cutoff], idx) => {
    const t = b * spb;
    const lp = filt(ctx, "lowpass", cutoff, 13.2);
    lp.frequency.setValueAtTime(cutoff, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + s16 * 1.4);
    const p = panNode(ctx, idx % 2 === 0 ? -0.35 : 0.35);
    lp.connect(p);
    p.connect(env(dry, t, 0.56, 0.003, s16 * 1.5));
    const o = osc(ctx, "sawtooth", midiHz(midi));
    o.connect(lp);
    start(o, t, s16 * 1.8);
  });
}

function shFmLeadLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, spb * 0.75, spb * 0.5, 0.44, 0.45, 4800);
  // Solar Horizon FM Hook (F#4, A#4, C#5, D5, C#5)
  const notes: Array<[number, number, number]> = [
    [0, 66, -0.35], [0.75, 70, 0.35], [1.5, 73, -0.2], [2.5, 74, 0.3], [3.25, 73, 0],
  ];
  for (const [b, midi, pan] of notes) {
    const t = b * spb;
    const hz = midiHz(midi);
    const lp = filt(ctx, "lowpass", 3800, 5.2);
    lp.frequency.setValueAtTime(3800, t);
    lp.frequency.exponentialRampToValueAtTime(750, t + spb * 0.48);
    const p = panNode(ctx, pan);
    lp.connect(p);
    p.connect(env(dry, t, 0.34, 0.005, spb * 0.48));
    for (const det of [-11, 11]) {
      const o = osc(ctx, "sawtooth", hz);
      o.detune.value = det;
      o.connect(lp);
      start(o, t, spb * 0.55);
    }
  }
}

function shAtmosPadLoop(ctx: OfflineAudioContext, bpm: number): void {
  const dur = barSeconds(bpm);
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addReverb(ctx, dry, ctx.destination, 1.6, 0.58, 3800, 180);

  const lp = filt(ctx, "lowpass", 1800, 2.4);
  lp.frequency.setValueAtTime(620, 0);
  lp.frequency.linearRampToValueAtTime(2200, dur * 0.5);
  lp.frequency.linearRampToValueAtTime(680, dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.01, 0);
  g.gain.linearRampToValueAtTime(0.26, 0.08);
  g.gain.setValueAtTime(0.26, dur - 0.08);
  g.gain.linearRampToValueAtTime(0.01, dur);
  lp.connect(g);
  g.connect(dry);

  // F# major / Phrygian Dominant pad triad [F#3, A#3, C#4] -> G major [G3, B3, D4]
  const chordA = [54, 58, 61];
  const chordB = [55, 59, 62];
  chordA.forEach((m, i) => {
    const o = osc(ctx, "sawtooth", midiHz(m));
    o.detune.value = (i - 1) * 9;
    const p = panNode(ctx, (i - 1) * 0.55);
    o.connect(p);
    p.connect(lp);
    o.start(0);
    o.stop(dur * 0.52);
  });
  chordB.forEach((m, i) => {
    const o = osc(ctx, "sawtooth", midiHz(m));
    o.detune.value = (i - 1) * 9;
    const p = panNode(ctx, (i - 1) * 0.55);
    o.connect(p);
    p.connect(lp);
    o.start(dur * 0.5);
    o.stop(dur);
  });
}

function shGateArpLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const s16 = spb / 4;
  const dry = ctx.createGain();
  dry.connect(ctx.destination);
  addStereoEcho(ctx, dry, ctx.destination, spb * 0.5, spb * 0.75, 0.4, 0.38, 4600);
  // Cyber Gate Euphoria Arp (16th notes in F# Phrygian Dominant)
  const seq = [66, 70, 73, 78, 73, 70, 67, 74, 66, 70, 73, 78, 79, 78, 74, 73];
  seq.forEach((midi, i) => {
    const t = i * s16;
    const lp = filt(ctx, "lowpass", 3400, 4.4);
    lp.frequency.exponentialRampToValueAtTime(640, t + s16 * 0.85);
    const p = panNode(ctx, i % 2 === 0 ? -0.45 : 0.45);
    lp.connect(p);
    p.connect(env(dry, t, 0.36, 0.003, s16 * 0.82));
    const o = osc(ctx, "square", midiHz(midi));
    o.connect(lp);
    start(o, t, s16 * 0.95);
  });
}

function shIntroPercLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  for (let i = 0; i < 4; i++) {
    technoHat(ctx.destination, (i + 0.5) * spb, 0.055, 0.36, false);
  }
  psyFmSquelch(ctx.destination, spb * 1.75, midiHz(66), spb * 0.35, 3.6, 1700, 0.44);
  psyFmSquelch(ctx.destination, spb * 3.75, midiHz(73), spb * 0.3, 4.2, 2000, 0.48);
}

function shSubPulseLoop(ctx: OfflineAudioContext, bpm: number): void {
  const spb = 60 / bpm;
  const bus = softClipBus(ctx, ctx.destination, 1.8);
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) * spb;
    const o = osc(ctx, "sine", midiHz(42)); // F#1 sub pulse
    o.connect(env(bus, t, 0.72, 0.008, spb * 0.42));
    start(o, t, spb * 0.48);
  }
}

// ---------------------------------------------------------------------------

/** Modern club bank: 58 studio-rendered Techno / Psytrance / Dark Psy / Acid generators. */
export const SYNTH_SPECS: SynthSpec[] = [
  { id: "kickSub", name: "BRLN RMBL", category: "kicks", genre: "techno", description: "Berlin warehouse kick with ducked sub rumble", color: COL_KICK, seconds: 0.56, render: gKickSub },
  { id: "kickDstr", name: "HARD TECH", category: "kicks", genre: "techno", description: "Overdriven industrial techno punch kick", color: COL_KICK, seconds: 0.48, render: gKickDstr },
  { id: "kick808", name: "SUB BOOM", category: "kicks", genre: "techno", description: "Deep 38Hz club sub kick with warm saturation", color: COL_KICK, seconds: 0.95, render: gKick808 },
  { id: "kickClick", name: "PSY LASER", category: "kicks", genre: "psytrance", description: "Ultra-snappy 145 BPM psytrance laser kick", color: COL_KICK, seconds: 0.26, render: gKickClick },
  { id: "kickLofi", name: "DARK FRST", category: "kicks", genre: "psycho", description: "Dark forest psy kick with focused transient", color: COL_KICK, seconds: 0.34, render: gKickLofi },
  { id: "kickPunch", name: "ACID 909", category: "kicks", genre: "acid", description: "Punchy saturated 909 club kick", color: COL_KICK, seconds: 0.32, render: gKickPunch },
  { id: "kickDeep", name: "WAREH SUB", category: "kicks", genre: "techno", description: "Seismic 36Hz dark room low-end kick", color: COL_KICK, seconds: 0.72, render: gKickDeep },

  { id: "snareNoise", name: "TECH SNR", category: "snares", genre: "techno", description: "Stereo warehouse snare with short metallic room", color: COL_SNARE, seconds: 0.45, render: gSnareNoise },
  { id: "snareTight", name: "PSY ZAP", category: "snares", genre: "psytrance", description: "FM laser snap snare for psytrance fills", color: COL_SNARE, seconds: 0.2, render: gSnareTight },
  { id: "snareFat", name: "IND CLANG", category: "snares", genre: "psycho", description: "Heavy metallic industrial clang snare", color: COL_SNARE, seconds: 0.55, render: gSnareFat },
  { id: "snareRim", name: "909 RIM", category: "snares", genre: "techno", description: "Resonant 909 rimshot with stereo click", color: COL_SNARE, seconds: 0.12, render: gSnareRim },
  { id: "snareClap", name: "909 CLAP", category: "snares", genre: "techno", description: "Layered stereo 909 clap with room tail", color: COL_SNARE, seconds: 0.45, render: gSnareClap },
  { id: "snareSide", name: "GLITCH SN", category: "snares", genre: "psycho", description: "Tight micro-glitch percussion snap", color: COL_SNARE, seconds: 0.12, render: gSnareSide },
  { id: "snareBrk", name: "ACID SNR", category: "snares", genre: "acid", description: "Saturated acid breakbeat snare", color: COL_SNARE, seconds: 0.3, render: gSnareBrk },

  { id: "hatCls", name: "909 CL HT", category: "hats", genre: "techno", description: "Crisp 909 closed hi-hat with FM air", color: COL_HAT, seconds: 0.1, render: gHatCls },
  { id: "hatOpen", name: "909 OP HT", category: "hats", genre: "techno", description: "Driving offbeat 909 open hi-hat", color: COL_HAT, seconds: 0.42, render: gHatOpen },
  { id: "hatMetal", name: "IND METAL", category: "hats", genre: "psycho", description: "Saturated industrial metallic hat", color: COL_HAT, seconds: 0.3, render: gHatMetal },
  { id: "hatShaker", name: "SHUF SHKR", category: "hats", genre: "psytrance", description: "Stereo 16th groove shaker pair", color: COL_HAT, seconds: 0.2, render: gHatShaker },
  { id: "hatRide", name: "TECH RIDE", category: "hats", genre: "techno", description: "Club 909 ride wash with bell ping", color: COL_HAT, seconds: 0.72, render: gHatRide },
  { id: "hatChime", name: "PSY PING", category: "hats", genre: "psytrance", description: "Psychedelic metallic ping with ping-pong delay", color: COL_HAT, seconds: 0.95, render: gHatChime },
  { id: "hatTick", name: "PSY TICK", category: "hats", genre: "psytrance", description: "Razor-tight 16th psytrance hat tick", color: COL_HAT, seconds: 0.08, render: gHatTick },

  { id: "tomLow", name: "TRIBAL LO", category: "perc", genre: "techno", description: "Saturated low tribal techno tom", color: COL_PERC, seconds: 0.45, render: gTomLow },
  { id: "tomMid", name: "TRIBAL MD", category: "perc", genre: "techno", description: "Punchy mid techno groove tom", color: COL_PERC, seconds: 0.34, render: gTomMid },
  { id: "tomHigh", name: "TRIBAL HI", category: "perc", genre: "techno", description: "Tight high percussive tom", color: COL_PERC, seconds: 0.28, render: gTomHigh },
  { id: "cowbell", name: "FM METAL", category: "perc", genre: "psycho", description: "Dark FM metallic warehouse hit", color: COL_PERC, seconds: 0.42, render: gCowbell },
  { id: "conga", name: "DUB PERC", category: "perc", genre: "techno", description: "Resonant dub percussion with stereo echo", color: COL_PERC, seconds: 0.55, render: gConga },
  { id: "woodblock", name: "FRST WOOD", category: "perc", genre: "psycho", description: "Forest psy FM wood pluck with delay", color: COL_PERC, seconds: 0.42, render: gWoodblock },
  { id: "clave", name: "ACID PING", category: "perc", genre: "acid", description: "Minimal resonant acid echo ping", color: COL_PERC, seconds: 0.45, render: gClave },

  { id: "bassSubC1", name: "SUB DROP", category: "bass", genre: "techno", description: "Seismic F1-to-C1 saturated sub drop", color: COL_BASS, seconds: 1.4, render: gBassSubC1 },
  { id: "bassSubC2", name: "PSY ROLL", category: "bass", genre: "psytrance", description: "Phase-locked 16th rolling psytrance bass burst", color: COL_BASS, seconds: 0.52, render: gBassSubC2 },
  { id: "bassSaw", name: "ACID 303", category: "bass", genre: "acid", description: "Resonant diode-clipped TB-303 acid squelch", color: COL_BASS, seconds: 0.48, render: gBassSaw },
  { id: "bassSquare", name: "FM GROWL", category: "bass", genre: "psycho", description: "Dark psy FM modulated growl bass", color: COL_BASS, seconds: 0.52, render: gBassSquare },
  { id: "bassGlide", name: "BRLN SUB", category: "bass", genre: "techno", description: "Berlin rolling lowpass sub glide", color: COL_BASS, seconds: 0.85, render: gBassGlide },
  { id: "bassDetune", name: "DARK REES", category: "bass", genre: "techno", description: "5-voice stereo detuned dark Reese bass", color: COL_BASS, seconds: 0.98, render: gBassDetune },
  { id: "bassWobble", name: "PSY WOBL", category: "bass", genre: "psycho", description: "Resonant LFO-swept psychedelic wobble bass", color: COL_BASS, seconds: 1.08, render: gBassWobble },

  { id: "melMinor", name: "DUB STAB", category: "melodic", genre: "techno", description: "Stereo Fm9 dub techno stab with ping-pong echo", color: COL_MEL, seconds: 1.15, render: gMelMinor },
  { id: "melMajor", name: "FM SQUEL", category: "melodic", genre: "psytrance", description: "Signature psytrance FM resonant squelch lead", color: COL_MEL, seconds: 0.95, render: gMelMajor },
  { id: "melPluck", name: "GOA ARP", category: "melodic", genre: "psytrance", description: "Phrygian Dominant Goa psytrance arp phrase", color: COL_MEL, seconds: 1.1, render: gMelPluck },
  { id: "melArpUp", name: "ACID SEQ", category: "melodic", genre: "acid", description: "Hypnotic 16th square acid synth sequence", color: COL_MEL, seconds: 1.1, render: gMelArpUp },
  { id: "melBell", name: "PSY BELL", category: "melodic", genre: "psycho", description: "Dark inharmonic FM bell in cavernous reverb", color: COL_MEL, seconds: 1.55, render: gMelBell },
  { id: "melOrgan", name: "RAVE STAB", category: "melodic", genre: "acid", description: "Warehouse rave minor chord stab with echo", color: COL_MEL, seconds: 1.0, render: gMelOrgan },
  { id: "melPad", name: "PSY DRONE", category: "melodic", genre: "psycho", description: "Dark Phrygian stereo atmos pad with filter sweep", color: COL_MEL, seconds: 2.2, render: gMelPad },

  { id: "fxSweepUp", name: "RISER UP", category: "fx", genre: "techno", description: "Warehouse tension riser with rising synth", color: COL_FX, seconds: 2.2, render: gFxSweepUp },
  { id: "fxDown", name: "SUB IMPCT", category: "fx", genre: "techno", description: "Seismic drop impact with filtered downlifter", color: COL_FX, seconds: 1.75, render: gFxDown },
  { id: "fxZap", name: "PSY LASER", category: "fx", genre: "psytrance", description: "High-energy FM psytrance laser zap", color: COL_FX, seconds: 0.65, render: gFxZap },
  { id: "fxLaser", name: "PSY GLTCH", category: "fx", genre: "psycho", description: "Triple dark psy FM glitch sequence", color: COL_FX, seconds: 0.72, render: gFxLaser },
  { id: "fxVinyl", name: "TAPE STOP", category: "fx", genre: "techno", description: "Power-off tape brake pitch collapse", color: COL_FX, seconds: 1.05, render: gFxVinyl },
  { id: "fxGate", name: "TRNC GATE", category: "fx", genre: "psytrance", description: "Rhythmic 14Hz gated stereo noise chop", color: COL_FX, seconds: 0.8, render: gFxGate },

  { id: "voxAh", name: "VOX CHOIR", category: "vox", genre: "psytrance", description: "Stereo detuned formant choir stab (Ah)", color: COL_VOX, seconds: 0.9, render: gVoxAh },
  { id: "voxOh", name: "DARK VOX", category: "vox", genre: "psycho", description: "Deep dark formant vocal pad (Oh)", color: COL_VOX, seconds: 0.9, render: gVoxOh },
  { id: "voxEh", name: "RAVE VOX", category: "vox", genre: "techno", description: "Bright stereo formant synth vox (Eh)", color: COL_VOX, seconds: 0.9, render: gVoxEh },
  { id: "voxOo", name: "PSY CHANT", category: "vox", genre: "psytrance", description: "Hypnotic echoed formant chant (Oo)", color: COL_VOX, seconds: 0.9, render: gVoxOo },

  { id: "loop4x4", name: "TECH 138", category: "loops", genre: "techno", description: "Peak-time Berlin techno kick, rumble & 909 hats", color: COL_LOOP, seconds: 0, render: loop4x4 },
  { id: "loopBreak", name: "PSY FULL", category: "loops", genre: "psytrance", description: "Full-On psytrance laser kick & 16th rolling bass", color: COL_LOOP, seconds: 0, render: loopBreak },
  { id: "loopHalf", name: "DARK PSY", category: "loops", genre: "psycho", description: "Dark forest psytrance groove with FM squelches", color: COL_LOOP, seconds: 0, render: loopHalf },
  { id: "loopHouse", name: "ACID 303L", category: "loops", genre: "acid", description: "Driving 909 + resonant 303 acid warehouse loop", color: COL_LOOP, seconds: 0, render: loopHouse },
  { id: "loopIndus", name: "INDUS 145", category: "loops", genre: "techno", description: "Hard industrial warehouse saturated techno loop", color: COL_LOOP, seconds: 0, render: loopIndustrial },
  { id: "loopHypno", name: "HYPNO DUB", category: "loops", genre: "techno", description: "Hypnotic dub techno loop with echoed minor stabs", color: COL_LOOP, seconds: 0, render: loopHypno },

  { id: "shKick", name: "SH KICK", category: "loops", genre: "psytrance", description: "Solar Horizon 140 BPM F#-tuned mainstage psy kick loop", color: COL_KICK, seconds: 0, render: shKickLoop },
  { id: "shHats", name: "SH HATS", category: "loops", genre: "psytrance", description: "Solar Horizon 16th 909 hats & psy clap drive loop", color: COL_HAT, seconds: 0, render: shHatsLoop },
  { id: "shSnareRoll", name: "SH ROLL", category: "loops", genre: "psytrance", description: "Solar Horizon accelerating 16th tension snare roll loop", color: COL_SNARE, seconds: 0, render: shSnareRollLoop },
  { id: "shClimaxRide", name: "SH RIDE", category: "loops", genre: "psytrance", description: "Solar Horizon peak climax 909 ride & tom cascade loop", color: COL_PERC, seconds: 0, render: shClimaxRideLoop },
  { id: "shBassBuild", name: "SH BSWP", category: "loops", genre: "psytrance", description: "Solar Horizon rising lowpass K-B-B-B bass filter sweep", color: COL_BASS, seconds: 0, render: shBassBuildLoop },
  { id: "shBassDrop", name: "SH BASS", category: "loops", genre: "psytrance", description: "Solar Horizon rolling K-B-B-B F#1 psy bassline loop", color: COL_BASS, seconds: 0, render: shBassDropLoop },
  { id: "shAcid303", name: "SH ACID", category: "loops", genre: "acid", description: "Solar Horizon resonant F# Phrygian 303 acid squelch loop", color: "#ffb020", seconds: 0, render: shAcid303Loop },
  { id: "shFmLead", name: "SH LEAD", category: "loops", genre: "psytrance", description: "Solar Horizon futuristic stereo FM hook loop", color: COL_MEL, seconds: 0, render: shFmLeadLoop },
  { id: "shAtmosPad", name: "SH PAD", category: "loops", genre: "psytrance", description: "Solar Horizon F# Phrygian cathedral atmos pad loop", color: COL_FX, seconds: 0, render: shAtmosPadLoop },
  { id: "shGateArp", name: "SH ARP", category: "loops", genre: "psytrance", description: "Solar Horizon cyber gate 16th euphoria arpeggio loop", color: COL_MEL, seconds: 0, render: shGateArpLoop },
  { id: "shIntroPerc", name: "SH ZAPS", category: "loops", genre: "psytrance", description: "Solar Horizon intro shimmer hats & stereo FM zaps loop", color: COL_SNARE, seconds: 0, render: shIntroPercLoop },
  { id: "shSubPulse", name: "SH SUB", category: "loops", genre: "psytrance", description: "Solar Horizon deep F#1 offbeat sub pulse loop", color: COL_BASS, seconds: 0, render: shSubPulseLoop },
];

function barSeconds(bpm: number): number {
  return (60 / bpm) * 4;
}

/**
 * Render the whole modern club bank in stereo. Loop samples are cut to exactly one bar at `bpm`.
 */
export async function buildSynthBank(bpm = 140): Promise<Map<string, AudioBuffer>> {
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
