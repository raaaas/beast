// LAUNCHPAD audio engine — an independent WebAudio graph + beat-grid
// scheduler. Deliberately NOT the app's Strudel engine. Design rules:
// - never throw into the UI (every node op is guarded)
// - full polyphony (voices never cancel each other)
// - loop pads land on a shared beat grid; one-shots fire immediately
// - works (silently) even while the AudioContext is suspended

import {
  claimAudioFocus,
  computePolyphonyHeadroom,
  createSoftLimiterCurve,
  registerAudioEngine,
} from "../audio/coordinator";
import type {
  LPBeat,
  LPMasterFx,
  LPPad,
  LPQuantize,
  LPSampleDef,
  LaunchpadEngineApi,
} from "./types";
import { buildSynthBank } from "./synth";
import {
  categoryColor,
  getUserSampleDefs,
  nextUserSampleId,
  registerSynthBuffers,
  registerUserSampleDef,
  removeUserSampleDef,
  resolveBuffer,
} from "./library";
import { encodeWav, listPersistedSamples, persistUserSample, removePersistedSample } from "./samples";

const TICK_MS = 25;
const LOOKAHEAD = 0.12; // scheduler lookahead in seconds
const BEATS_PER_BAR = 4;

// ---------- pure grid math (exported for tests) ----------

export function secondsPerBeat(bpm: number): number {
  return 60 / bpm;
}

export function barSeconds(bpm: number): number {
  return secondsPerBeat(bpm) * BEATS_PER_BAR;
}

function gridSeconds(bpm: number, q: LPQuantize): number {
  const spb = secondsPerBeat(bpm);
  if (q === "bar") return spb * BEATS_PER_BAR;
  if (q === "half") return spb * 2;
  return spb; // "beat" and "off"
}

/** Next grid boundary strictly after `now` for the given quantize ("off" = now). */
export function nextGridTime(now: number, t0: number, bpm: number, q: LPQuantize): number {
  if (q === "off") return now;
  const elapsed = now - t0;
  if (elapsed < 0) return t0; // grid hasn't started yet
  const grid = gridSeconds(bpm, q);
  return t0 + (Math.floor(elapsed / grid) + 1) * grid;
}

/** Beat snapshot at `now` on the engine's shared grid. */
export function beatAt(now: number, t0: number, bpm: number): LPBeat {
  const spb = secondsPerBeat(bpm);
  const elapsed = Math.max(0, now - t0);
  const bar = Math.floor(elapsed / (spb * BEATS_PER_BAR));
  const within = elapsed - bar * spb * BEATS_PER_BAR;
  const beat = Math.floor(within / spb);
  const pos = (within - beat * spb) / spb;
  return { bar, beat, pos };
}

/** Phase-locked buffer offset (in seconds) so newly triggered loops sync instantly to the running beat grid. */
export function phaseLockedOffset(at: number, t0: number, rate: number, bufDur: number): number {
  if (bufDur <= 0 || rate <= 0) return 0;
  const elapsed = Math.max(0, at - t0) * rate;
  return elapsed % bufDur;
}

// ---------- misc helpers ----------

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** pad.cutoff 0..1 -> Hz, ~120Hz..18kHz exponential. */
export function cutoffHz(cutoff: number): number {
  return 120 * Math.pow(150, clamp(cutoff, 0, 1));
}

/** pad.cutoff 0..1 for highpass pads -> Hz, ~150Hz..12kHz exponential. */
export function hpCutoffHz(cutoff: number): number {
  return 150 * Math.pow(80, clamp(cutoff, 0, 1));
}

/** masterFx.filter 0..1 -> Hz, ~200Hz..18kHz exponential. */
export function masterFilterHz(v: number): number {
  return 200 * Math.pow(90, clamp(v, 0, 1));
}

function driveCurve(drive: number): Float32Array<ArrayBuffer> {
  // normalized tanh soft-clip; 0 drive stays (almost) linear
  const k = clamp(drive, 0, 1) * 20 + 0.001;
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/** Procedural reverb IR: stereo decaying noise. */
function makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    }
  }
  return ir;
}

function reverseBuffer(ctx: AudioContext, buf: AudioBuffer): AudioBuffer | null {
  try {
    const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0, n = src.length; i < n; i++) dst[i] = src[n - 1 - i] ?? 0;
    }
    return out;
  } catch {
    return null;
  }
}

// ---------- engine ----------

interface Graph {
  padsBus: GainNode;
  headroomGain: GainNode;
  shaper: WaveShaperNode;
  stutterGain: GainNode;
  stutterDepth: GainNode;
  lfo: OscillatorNode;
  gateGain: GainNode;
  gateDepth: GainNode;
  gateLfo: OscillatorNode;
  masterFilter: BiquadFilterNode;
  /** null when the browser lacks StereoPanner (old Safari) — chain skips it */
  masterPan: StereoPannerNode | null;
  masterGain: GainNode;
  analyser: AnalyserNode;
  sendBus: GainNode;
  reverbWet: GainNode;
  delayNode: DelayNode;
  delayWet: GainNode;
}

interface Voice {
  padId: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  loop: boolean;
  rate: number;
  bufDur: number;
  startAt: number;
  offset: number;
  stopped: boolean;
}

interface QueuedStart {
  pad: LPPad;
  sample: LPSampleDef;
  at: number;
}

class LaunchpadEngine implements LaunchpadEngineApi {
  private ctx: AudioContext | null = null;
  private g: Graph | null = null;
  private ready = false;
  private bpm = 140;
  private t0 = 0;
  private timer: number | null = null;
  private fx: LPMasterFx = { filter: 1, reverb: 0.25, delay: 0.18, drive: 0.06, stutter: false, gate: false, pan: 0 };
  private volume = 1;

  private voices = new Map<string, Set<Voice>>();
  private padCfg = new Map<string, LPPad>();
  private queuedStarts: QueuedStart[] = [];
  private queuedStops: { padId: string; at: number }[] = [];
  private reversed = new Map<string, AudioBuffer>();
  private beatCbs = new Set<(beat: LPBeat) => void>();
  private padCbs = new Set<(padId: string, playing: boolean) => void>();
  private lastBeatKey = -1;

  constructor() {
    registerAudioEngine("launchpad", () => this.stopAll());
  }

  async init(): Promise<void> {
    if (this.ready) return;
    try {
      const ctx = new AudioContext();
      const g = this.buildGraph(ctx);
      const bank = await buildSynthBank(this.bpm);
      if (bank.size > 0) registerSynthBuffers(bank);
      this.ctx = ctx;
      this.g = g;
      this.t0 = ctx.currentTime + 0.05;
      this.ready = true;
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = window.setInterval(() => this.tick(), TICK_MS);
      console.info(`[launchpad] engine ready — ${bank.size} samples @ ${this.bpm} bpm`);
      // restore persisted user samples in the background (never blocks readiness)
      void this.restoreUserSamples();
    } catch {
      // no WebAudio (or blocked): stay not-ready and silent, never throw
      this.ctx = null;
      this.g = null;
      this.ready = false;
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  setBpm(bpm: number): void {
    this.bpm = clamp(Math.round(bpm * 10) / 10, 40, 240);
    const { ctx, g } = this;
    if (!ctx || !g) return;
    try {
      const now = ctx.currentTime;
      g.delayNode.delayTime.setTargetAtTime(secondsPerBeat(this.bpm) * 0.75, now, 0.05);
      g.lfo.frequency.setTargetAtTime((this.bpm / 60) * 2, now, 0.05);
      g.gateLfo.frequency.setTargetAtTime((this.bpm / 60) * 4, now, 0.05);
    } catch {
      // ignore
    }
  }

  getBpm(): number {
    return this.bpm;
  }

  // -- pads -----------------------------------------------------------------

  /** tap → one-shot / hold fires NOW (polyphonic; loop pads defer to launchPad) */
  triggerPad(pad: LPPad, sample: LPSampleDef): void {
    const ctx = this.ctx;
    if (!ctx) return;
    claimAudioFocus("launchpad");
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    this.padCfg.set(pad.id, pad);
    if (pad.mode === "loop") {
      this.launchPad(pad, sample);
      return;
    }
    this.startVoice(pad, sample, ctx.currentTime + 0.005, pad.mode === "hold", false);
  }

  /** release a hold pad — short fade so it never clicks */
  releasePad(padId: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.stopVoicesNow(padId, ctx.currentTime + 0.005, 0.06);
  }

  /** launch a loop pad on the shared beat grid — immediate & phase-locked when quantize is "off" */
  launchPad(pad: LPPad, sample: LPSampleDef): void {
    const ctx = this.ctx;
    if (!ctx) return;
    claimAudioFocus("launchpad");
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    this.padCfg.set(pad.id, pad);
    // already sounding or queued → leave it alone (toggle lives in the UI)
    if (this.isPadPlaying(pad.id) || this.queuedStarts.some((q) => q.pad.id === pad.id)) return;
    // a pending quantized stop is superseded by a re-launch
    this.queuedStops = this.queuedStops.filter((q) => q.padId !== pad.id);

    if (pad.quantize === "off") {
      const at = ctx.currentTime + 0.005;
      const syncToExisting = this.hasActiveLoop();
      if (!syncToExisting) this.t0 = at;
      this.startVoice(pad, sample, at, true, syncToExisting);
      return;
    }

    const at = Math.max(nextGridTime(ctx.currentTime, this.t0, this.bpm, pad.quantize), ctx.currentTime + 0.005);
    this.queuedStarts.push({ pad, sample, at });
  }

  /** stop a loop pad — immediate for quantize "off", else next boundary */
  stopPad(padId: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.queuedStarts = this.queuedStarts.filter((q) => q.pad.id !== padId);
    if (!this.isPadPlaying(padId)) return;
    const quantize = this.padCfg.get(padId)?.quantize ?? "off";
    if (quantize === "off") {
      this.stopVoicesNow(padId, ctx.currentTime + 0.005);
      return;
    }
    // avoid stacking duplicate stops on the same boundary
    this.queuedStops = this.queuedStops.filter((q) => q.padId !== padId);
    this.queuedStops.push({ padId, at: nextGridTime(ctx.currentTime, this.t0, this.bpm, quantize) });
  }

  stopAll(): void {
    this.queuedStarts = [];
    this.queuedStops = [];
    const ctx = this.ctx;
    if (!ctx) return;
    for (const padId of [...this.voices.keys()]) {
      this.stopVoicesNow(padId, ctx.currentTime + 0.005, 0.03);
    }
  }

  isPadPlaying(padId: string): boolean {
    return (this.voices.get(padId)?.size ?? 0) > 0;
  }

  private hasActiveLoop(): boolean {
    for (const set of this.voices.values()) {
      for (const v of set) {
        if (v.loop && !v.stopped) return true;
      }
    }
    return false;
  }

  /** audible loop pads report loop-cycle progress 0..1 (oneshots: elapsed fraction) */
  padProgress(padId: string): number {
    const { ctx } = this;
    const set = this.voices.get(padId);
    if (!ctx || !set || set.size === 0) return 0;
    const v = set.values().next().value;
    if (!v || v.bufDur <= 0) return 0;
    const elapsed = Math.max(0, ctx.currentTime - v.startAt) * v.rate + v.offset;
    if (v.loop) return (elapsed % v.bufDur) / v.bufDur;
    return clamp(elapsed / v.bufDur, 0, 1);
  }

  // -- master fx ------------------------------------------------------------

  setMasterFx(patch: Partial<LPMasterFx>): void {
    this.fx = { ...this.fx, ...patch };
    const { ctx, g } = this;
    if (!ctx || !g) return;
    try {
      const now = ctx.currentTime;
      if (patch.filter !== undefined) {
        g.masterFilter.frequency.setTargetAtTime(masterFilterHz(patch.filter), now, 0.02);
      }
      if (patch.reverb !== undefined) {
        g.reverbWet.gain.setTargetAtTime(clamp(patch.reverb, 0, 1), now, 0.02);
      }
      if (patch.delay !== undefined) {
        g.delayWet.gain.setTargetAtTime(clamp(patch.delay, 0, 1), now, 0.02);
      }
      if (patch.drive !== undefined) {
        g.shaper.curve = driveCurve(patch.drive);
      }
      if (patch.stutter !== undefined) {
        this.setStutter(patch.stutter, now);
      }
      if (patch.gate !== undefined) {
        this.setGate(patch.gate, now);
      }
      if (patch.pan !== undefined && g.masterPan) {
        g.masterPan.pan.setTargetAtTime(clamp(patch.pan, -1, 1), now, 0.02);
      }
    } catch {
      // fx node ops must never reach the UI
    }
  }

  getMasterFx(): LPMasterFx {
    return { ...this.fx };
  }

  // -- master volume ----------------------------------------------------------

  setMasterVolume(v: number): void {
    this.volume = clamp(v, 0, 1.5);
    const { ctx, g } = this;
    if (!ctx || !g) return;
    try {
      g.masterGain.gain.setTargetAtTime(0.9 * this.volume, ctx.currentTime, 0.02);
    } catch {
      // node ops must never reach the UI
    }
  }

  getMasterVolume(): number {
    return this.volume;
  }

  // -- events / lifecycle ---------------------------------------------------

  onBeat(cb: (beat: LPBeat) => void): () => void {
    this.beatCbs.add(cb);
    return () => {
      this.beatCbs.delete(cb);
    };
  }

  onPadState(cb: (padId: string, playing: boolean) => void): () => void {
    this.padCbs.add(cb);
    return () => {
      this.padCbs.delete(cb);
    };
  }

  /** call inside a user gesture to unlock audio */
  async resume(): Promise<void> {
    try {
      await this.ctx?.resume();
    } catch {
      // still suspended — the next gesture retries
    }
  }

  /** audition any sample through the master chain */
  preview(sample: LPSampleDef, gain = 0.6): void {
    const { ctx, g } = this;
    if (!ctx || !g) return;
    try {
      const buf = this.bufferFor(sample, false);
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const out = ctx.createGain();
      out.gain.value = clamp(gain, 0, 1.5);
      src.connect(out);
      out.connect(g.padsBus);
      src.start(ctx.currentTime + 0.005);
      src.onended = () => {
        try {
          src.disconnect();
          out.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // preview must never throw
    }
  }

  // -- user samples ----------------------------------------------------------

  registerUserSample(name: string, buffer: AudioBuffer): LPSampleDef {
    const id = nextUserSampleId();
    const def: LPSampleDef = {
      id,
      name: (name || "USER SOUND").toUpperCase().slice(0, 24),
      category: "user",
      duration: buffer.duration,
      color: categoryColor("user"),
      source: "pack",
    };
    registerUserSampleDef(def, buffer);
    // persist as WAV — decodeAudioData round-trips it on the next init
    try {
      const wav = encodeWav(buffer);
      void persistUserSample(id, wav, { name: def.name, duration: def.duration }).catch((e) =>
        console.warn("[launchpad] persist user sample failed", e),
      );
    } catch (e) {
      console.warn("[launchpad] encode user sample failed", e);
    }
    return def;
  }

  deleteUserSample(id: string): void {
    removeUserSampleDef(id);
    void removePersistedSample(id).catch((e) => console.warn("[launchpad] remove user sample failed", e));
  }

  userSamples(): LPSampleDef[] {
    return getUserSampleDefs();
  }

  // -- internals -------------------------------------------------------------

  private buildGraph(ctx: AudioContext): Graph {
    // dry: padsBus -> headroomGain -> drive -> stutter gate -> gate FX -> masterFilter
    //      -> masterPan -> masterGain -> limiter -> analyser -> out
    const padsBus = ctx.createGain();
    const headroomGain = ctx.createGain();
    headroomGain.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve(this.fx.drive);
    shaper.oversample = "2x";
    const stutterGain = ctx.createGain();
    stutterGain.gain.value = 1;
    const gateGain = ctx.createGain();
    gateGain.gain.value = 1;
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = masterFilterHz(this.fx.filter);
    masterFilter.Q.value = 0.5;
    let masterPan: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === "function") {
      try {
        masterPan = ctx.createStereoPanner();
        masterPan.pan.value = clamp(this.fx.pan, -1, 1);
      } catch {
        masterPan = null; // very old Safari — stay silent, stay mono
      }
    }
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.9;
    padsBus.connect(headroomGain);
    headroomGain.connect(shaper);
    shaper.connect(stutterGain);
    stutterGain.connect(gateGain);
    gateGain.connect(masterFilter);
    if (masterPan) {
      masterFilter.connect(masterPan);
      masterPan.connect(masterGain);
    } else {
      masterFilter.connect(masterGain);
    }
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    let outputStage: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === "function") {
      try {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -3;
        comp.knee.value = 12;
        comp.ratio.value = 3;
        comp.attack.value = 0.008;
        comp.release.value = 0.12;
        const softClip = ctx.createWaveShaper();
        softClip.curve = createSoftLimiterCurve(1024);
        softClip.oversample = "2x";
        masterGain.connect(comp);
        comp.connect(softClip);
        outputStage = softClip;
      } catch {
        outputStage = masterGain;
      }
    }
    outputStage.connect(analyser);
    analyser.connect(ctx.destination);

    // sends: per-voice sends -> sendBus -> reverb/delay wet -> masterGain
    const sendBus = ctx.createGain();
    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx, 1.8);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = this.fx.reverb;
    sendBus.connect(reverb);
    reverb.connect(reverbWet);
    reverbWet.connect(masterGain);

    const delayNode = ctx.createDelay(2);
    delayNode.delayTime.value = secondsPerBeat(this.bpm) * 0.75; // 3/8 beat
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const delayWet = ctx.createGain();
    delayWet.gain.value = this.fx.delay;
    sendBus.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(masterGain);
    delayNode.connect(feedback);
    feedback.connect(delayNode);

    // stutter = hard gate tremolo at 1/8 beat: square LFO swings the gain 0..1
    const lfo = ctx.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = (this.bpm / 60) * 2;
    const stutterDepth = ctx.createGain();
    stutterDepth.gain.value = 0; // disengaged
    lfo.connect(stutterDepth);
    stutterDepth.connect(stutterGain.gain);
    lfo.start();

    // gate FX = same trick at 1/4 beat — its own LFO+depth pair so stutter
    // and gate stay independent (both engaged just multiply)
    const gateLfo = ctx.createOscillator();
    gateLfo.type = "square";
    gateLfo.frequency.value = (this.bpm / 60) * 4;
    const gateDepth = ctx.createGain();
    gateDepth.gain.value = 0; // disengaged
    gateLfo.connect(gateDepth);
    gateDepth.connect(gateGain.gain);
    gateLfo.start();

    return {
      padsBus,
      headroomGain,
      shaper,
      stutterGain,
      stutterDepth,
      lfo,
      gateGain,
      gateDepth,
      gateLfo,
      masterFilter,
      masterPan,
      masterGain,
      analyser,
      sendBus,
      reverbWet,
      delayNode,
      delayWet,
    };
  }

  private updatePolyphonyHeadroom(): void {
    const { ctx, g } = this;
    if (!ctx || !g) return;
    let activeCount = 0;
    for (const set of this.voices.values()) {
      for (const v of set) {
        if (!v.stopped) activeCount++;
      }
    }
    const target = computePolyphonyHeadroom(activeCount, 0.36);
    try {
      g.headroomGain.gain.setTargetAtTime(target, ctx.currentTime, 0.025);
    } catch {
      // ignore
    }
  }

  getAnalyser(): AnalyserNode | null {
    return this.g?.analyser ?? null;
  }

  private setStutter(on: boolean, now: number): void {
    const g = this.g;
    if (!g) return;
    // engaged: gain base 0.5 with ±0.5 LFO => hard 0..1 gate at 1/8 beat
    g.stutterDepth.gain.setTargetAtTime(on ? 0.5 : 0, now, 0.005);
    g.stutterGain.gain.setTargetAtTime(on ? 0.5 : 1, now, 0.005);
  }

  private setGate(on: boolean, now: number): void {
    const g = this.g;
    if (!g) return;
    // same shape as stutter, quarter-beat rate: base 0.5 ± 0.5 => hard 0..1
    g.gateDepth.gain.setTargetAtTime(on ? 0.5 : 0, now, 0.005);
    g.gateGain.gain.setTargetAtTime(on ? 0.5 : 1, now, 0.005);
  }

  /** resolve the sample's buffer, reversing (and caching) when asked */
  private bufferFor(sample: LPSampleDef, reverse: boolean): AudioBuffer | null {
    const base = resolveBuffer(sample);
    if (!base) return null;
    if (!reverse) return base;
    const cached = this.reversed.get(sample.id);
    if (cached) return cached;
    const ctx = this.ctx;
    if (!ctx) return null;
    const rev = reverseBuffer(ctx, base);
    if (!rev) return null;
    this.reversed.set(sample.id, rev);
    return rev;
  }

  private startVoice(pad: LPPad, sample: LPSampleDef, at: number, loop: boolean, phaseLock = false): void {
    const ctx = this.ctx;
    const g = this.g;
    if (!ctx || !g) return;
    try {
      const buf = this.bufferFor(sample, pad.reverse);
      if (!buf) return;
      const rate = Math.pow(2, clamp(pad.pitch, -12, 12) / 12);
      const offset = loop && phaseLock ? phaseLockedOffset(at, this.t0, rate, buf.duration) : 0;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.loop = loop;

      const isHp = pad.filterType === "hp";
      const filt = ctx.createBiquadFilter();
      filt.type = isHp ? "highpass" : "lowpass";
      filt.frequency.value = isHp ? hpCutoffHz(pad.cutoff) : cutoffHz(pad.cutoff);
      filt.Q.value = 0.5;

      // stereo position (skip silently where StereoPanner is missing)
      let pan: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === "function") {
        try {
          pan = ctx.createStereoPanner();
          pan.pan.value = clamp(pad.pan, -1, 1);
        } catch {
          pan = null;
        }
      }

      const out = ctx.createGain();
      out.gain.setValueAtTime(0, at);
      out.gain.linearRampToValueAtTime(clamp(pad.gain, 0, 1.5), at + 0.012);
      // per-pad decay/choke: fade out over `decay` seconds, then hard-stop
      if (pad.decay > 0) {
        out.gain.setTargetAtTime(0, at + 0.012, Math.max(0.001, pad.decay / 4));
        src.stop(at + pad.decay * 2);
      }

      src.connect(filt);
      filt.connect(pan ?? out);
      if (pan) pan.connect(out);
      out.connect(g.padsBus);
      // per-pad sends
      if (pad.reverb > 0.001) {
        const send = ctx.createGain();
        send.gain.value = clamp(pad.reverb, 0, 1);
        out.connect(send);
        send.connect(g.sendBus);
      }
      if (pad.delay > 0.001) {
        const send = ctx.createGain();
        send.gain.value = clamp(pad.delay, 0, 1);
        out.connect(send);
        send.connect(g.sendBus);
      }

      src.start(at, offset);
      const voice: Voice = {
        padId: pad.id,
        src,
        gain: out,
        loop,
        rate,
        bufDur: buf.duration,
        startAt: at,
        offset,
        stopped: false,
      };
      src.onended = () => this.endVoice(voice);
      let set = this.voices.get(pad.id);
      if (!set) {
        set = new Set();
        this.voices.set(pad.id, set);
      }
      set.add(voice);
      this.updatePolyphonyHeadroom();
      for (const cb of this.padCbs) this.safeCall(() => cb(pad.id, true));
    } catch {
      // a bad buffer or node state must never reach the UI
    }
  }

  /** fade + stop every voice of a pad at `at` (immediate UI toggle + click-free fade tail). */
  private stopVoicesNow(padId: string, at: number, fade = 0.04): void {
    const set = this.voices.get(padId);
    if (!set) return;
    this.voices.delete(padId);
    for (const v of set) {
      if (v.stopped) continue;
      v.stopped = true;
      v.src.onended = () => {
        try {
          v.src.onended = null;
          v.src.disconnect();
          v.gain.disconnect();
        } catch {
          // ignore double-disconnect
        }
      };
      try {
        v.gain.gain.cancelScheduledValues(at);
        v.gain.gain.setTargetAtTime(0, at, Math.max(0.005, fade / 3));
        v.src.stop(at + fade + 0.05);
      } catch {
        // already stopped
      }
    }
    this.updatePolyphonyHeadroom();
    for (const cb of this.padCbs) this.safeCall(() => cb(padId, false));
  }

  private endVoice(voice: Voice): void {
    try {
      voice.src.onended = null;
      voice.src.disconnect();
      voice.gain.disconnect();
    } catch {
      // ignore double-disconnect
    }
    const set = this.voices.get(voice.padId);
    if (!set) return;
    set.delete(voice);
    if (set.size === 0) {
      this.voices.delete(voice.padId);
      this.updatePolyphonyHeadroom();
      for (const cb of this.padCbs) this.safeCall(() => cb(voice.padId, false));
    } else {
      this.updatePolyphonyHeadroom();
    }
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // beat events (fire once per beat on the shared grid)
      const beat = beatAt(now, this.t0, this.bpm);
      const key = beat.bar * BEATS_PER_BAR + beat.beat;
      if (key !== this.lastBeatKey) {
        this.lastBeatKey = key;
        for (const cb of this.beatCbs) this.safeCall(() => cb(beat));
      }

      // queued loop starts inside the lookahead window
      if (this.queuedStarts.length > 0) {
        const remaining: QueuedStart[] = [];
        for (const q of this.queuedStarts) {
          if (q.at <= now + LOOKAHEAD) this.startVoice(q.pad, q.sample, Math.max(q.at, now + 0.005), true);
          else remaining.push(q);
        }
        this.queuedStarts = remaining;
      }

      // queued quantized stops
      if (this.queuedStops.length > 0) {
        const remaining: { padId: string; at: number }[] = [];
        for (const q of this.queuedStops) {
          if (q.at <= now + LOOKAHEAD) this.stopVoicesNow(q.padId, Math.max(q.at, now + 0.005));
          else remaining.push(q);
        }
        this.queuedStops = remaining;
      }
    } catch {
      // a scheduler hiccup must never reach the UI
    }
  }

  private safeCall(fn: () => void): void {
    try {
      fn();
    } catch {
      // a bad listener must not kill the scheduler
    }
  }

  /** decode persisted user samples back into the library (best-effort) */
  private async restoreUserSamples(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const records = await listPersistedSamples();
      for (const rec of records) {
        try {
          // decodeAudioData detaches the buffer — hand it a copy
          const buf = await ctx.decodeAudioData(rec.blob.slice(0));
          registerUserSampleDef(
            {
              id: rec.id,
              name: rec.name,
              category: "user",
              duration: buf.duration,
              color: categoryColor("user"),
              source: "pack",
            },
            buf,
          );
        } catch (e) {
          console.warn("[launchpad] restore user sample failed", rec.id, e);
        }
      }
    } catch (e) {
      console.warn("[launchpad] restore user samples failed", e);
    }
  }
}

let singleton: LaunchpadEngine | null = null;

export function getLaunchpadEngine(): LaunchpadEngineApi {
  if (!singleton) singleton = new LaunchpadEngine();
  return singleton;
}

export function getLaunchpadAnalyser(): AnalyserNode | null {
  return singleton?.getAnalyser() ?? null;
}
