import { encodeWav } from "../launchpad/samples";
import { midiToFreq } from "../synth/liveSynth";
import type {
  DawPlaybackMode,
  GsChannel,
  GsEffect,
  GsKey,
  GsPattern,
  GsSong,
  GsSynth,
} from "./types";

interface ScheduledNote {
  pattern: GsPattern;
  key: GsKey;
  timeSec: number;
  durationSec: number;
}

function createDistortionCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(n);
  const k = 1 + Math.max(0, Math.min(1, drive)) * 45;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function createReverbImpulse(ctx: BaseAudioContext, decaySec = 2.2): AudioBuffer {
  const duration = Math.max(0.4, Math.min(5, decaySec));
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    // Deterministic-ish smooth decaying noise tail
    let seed = 1337 + ch * 7919;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 2147483647) * 2 - 1;
      const env = Math.pow(1 - i / length, 2.6);
      data[i] = white * env;
    }
  }
  return buffer;
}

function isChannelAudible(song: GsSong, channelId: string): boolean {
  const ch = song.channels[channelId];
  if (!ch) return true;
  if (!ch.toggle) return false;
  if (channelId === "main") return true;
  const anySolo = Object.values(song.channels).some((c) => c.id !== "main" && c.solo);
  if (anySolo && !ch.solo) return false;
  const main = song.channels.main;
  if (main && !main.toggle) return false;
  return true;
}

/** Synthesize a single TR-909 style drum hit into the destination node. */
function triggerDrumVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  key: GsKey,
  startTime: number,
): void {
  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(key.pan, startTime);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(Math.max(0.05, key.gain), startTime);
  amp.connect(pan);
  pan.connect(dest);

  const midi = key.key;

  if (midi <= 37) {
    // Punchy 909 / Psytrance Kick (lowpass shapes click brightness & tightness)
    const crisp = Math.max(0, Math.min(1, key.lowpass));
    const tailSec = 0.22 + (1 - crisp) * 0.09;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(175 + crisp * 75, startTime);
    osc.frequency.exponentialRampToValueAtTime(46.25, startTime + 0.048);
    osc.frequency.exponentialRampToValueAtTime(38, startTime + tailSec * 0.9);

    const kGain = ctx.createGain();
    kGain.gain.setValueAtTime(1.0, startTime);
    kGain.gain.exponentialRampToValueAtTime(0.001, startTime + tailSec);

    const click = ctx.createOscillator();
    click.type = "triangle";
    click.frequency.setValueAtTime(1600 + crisp * 1800, startTime);
    click.frequency.exponentialRampToValueAtTime(160, startTime + 0.014);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.28 + crisp * 0.24, startTime);
    cGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.017);

    osc.connect(kGain);
    kGain.connect(amp);
    click.connect(cGain);
    cGain.connect(amp);
    osc.start(startTime);
    osc.stop(startTime + tailSec + 0.02);
    click.start(startTime);
    click.stop(startTime + 0.025);
    return;
  }

  if (midi === 45) {
    // Low Tom
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190, startTime);
    osc.frequency.exponentialRampToValueAtTime(86, startTime + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.85, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);
    osc.connect(g);
    g.connect(amp);
    osc.start(startTime);
    osc.stop(startTime + 0.24);
    return;
  }

  if (midi === 49) {
    // FM Metallic Perc / Psy Zap (lowpass modulates FM pitch & laser sweep)
    const bright = Math.max(0.1, Math.min(1, key.lowpass));
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();
    carrier.type = "triangle";
    carrier.frequency.setValueAtTime(480 + bright * 980, startTime);
    carrier.frequency.exponentialRampToValueAtTime(180 + bright * 120, startTime + 0.11);
    mod.frequency.setValueAtTime(920 + bright * 840, startTime);
    modG.gain.setValueAtTime(520 + bright * 460, startTime);
    modG.gain.exponentialRampToValueAtTime(24, startTime + 0.095);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.72, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.125);
    mod.connect(modG);
    modG.connect(carrier.frequency);
    carrier.connect(g);
    g.connect(amp);
    mod.start(startTime);
    carrier.start(startTime);
    mod.stop(startTime + 0.13);
    carrier.stop(startTime + 0.13);
    return;
  }

  // Noise-based drums: Snare (38), Clap (39), Closed Hat (42), Open Hat (46), Ride (51)
  const dur = midi === 46 ? 0.28 : midi === 51 ? 0.36 : midi === 39 ? 0.19 : midi === 38 ? 0.18 : 0.055;
  const bufLen = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;

  const filt = ctx.createBiquadFilter();
  if (midi === 38) {
    filt.type = "highpass";
    filt.frequency.setValueAtTime(950, startTime);
  } else if (midi === 39) {
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(1500, startTime);
    filt.Q.setValueAtTime(1.6, startTime);
  } else if (midi === 51) {
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(6200, startTime);
    filt.Q.setValueAtTime(2.5, startTime);
  } else {
    filt.type = "highpass";
    filt.frequency.setValueAtTime(midi === 46 ? 6800 : 8400, startTime);
  }

  const nGain = ctx.createGain();
  if (midi === 39) {
    // 909 triple-burst clap envelope
    nGain.gain.setValueAtTime(0.85, startTime);
    nGain.gain.setValueAtTime(0.15, startTime + 0.011);
    nGain.gain.setValueAtTime(0.85, startTime + 0.022);
    nGain.gain.setValueAtTime(0.15, startTime + 0.033);
    nGain.gain.setValueAtTime(0.9, startTime + 0.044);
    nGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
  } else {
    nGain.gain.setValueAtTime(midi === 42 ? 0.55 : 0.72, startTime);
    nGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
  }

  noise.connect(filt);
  filt.connect(nGain);
  nGain.connect(amp);
  noise.start(startTime);
  noise.stop(startTime + dur + 0.01);

  if (midi === 38) {
    // Snare tonal body
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(220, startTime);
    body.frequency.exponentialRampToValueAtTime(135, startTime + 0.07);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.65, startTime);
    bGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.11);
    body.connect(bGain);
    bGain.connect(amp);
    body.start(startTime);
    body.stop(startTime + 0.12);
  }
}

/** Synthesize a GridSound multi-oscillator polyphonic synth voice with ADSR, filter, per-key LP/HP & LFO. */
function triggerSynthVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  synth: GsSynth,
  key: GsKey,
  startTime: number,
  durationSec: number,
): void {
  const baseFreq = midiToFreq(key.key);
  const env = synth.env;
  const attack = Math.max(0.002, env.attack);
  const decay = Math.max(0.01, env.decay);
  const sustain = Math.max(0.001, env.sustain);
  const release = Math.max(0.015, env.release);
  const noteOffTime = startTime + Math.max(0.03, durationSec);
  const stopTime = noteOffTime + release + 0.03;

  // Voice filter chain: Synth resonant LPF + per-key LPF scaling + optional per-key HPF
  const lpf = ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.Q.setValueAtTime(synth.filter.resonance, startTime);

  const keyLpScale = 0.15 + 0.85 * Math.max(0, Math.min(1, key.lowpass));
  const baseCut = Math.max(90, Math.min(18000, synth.filter.cutoff * keyLpScale));
  const peakCut = Math.max(baseCut, Math.min(18000, baseCut + synth.filter.envMod * 6500 * keyLpScale));
  lpf.frequency.setValueAtTime(peakCut, startTime);
  lpf.frequency.exponentialRampToValueAtTime(baseCut, startTime + Math.max(0.02, decay));

  let postFilter: AudioNode = lpf;
  if (key.highpass > 0.02) {
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.setValueAtTime(40 + key.highpass * 3200, startTime);
    lpf.connect(hpf);
    postFilter = hpf;
  }

  // Amplitude ADSR
  const amp = ctx.createGain();
  const peakGain = Math.max(0.02, key.gain * 0.42);
  amp.gain.setValueAtTime(0.0001, startTime);
  amp.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  amp.gain.exponentialRampToValueAtTime(
    Math.max(0.0005, peakGain * sustain),
    startTime + attack + decay,
  );
  amp.gain.setValueAtTime(Math.max(0.0005, peakGain * sustain), noteOffTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + release);

  // Per-note pan
  const voicePan = ctx.createStereoPanner();
  voicePan.pan.setValueAtTime(Math.max(-1, Math.min(1, key.pan)), startTime);

  postFilter.connect(amp);
  amp.connect(voicePan);
  voicePan.connect(dest);

  // Optional LFO
  let lfoOsc: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  if (synth.lfo.toggle && synth.lfo.amp > 0.01) {
    lfoOsc = ctx.createOscillator();
    lfoOsc.type = synth.lfo.type;
    lfoOsc.frequency.setValueAtTime(synth.lfo.rate, startTime);
    lfoGain = ctx.createGain();
    if (synth.lfo.target === "cutoff") {
      lfoGain.gain.setValueAtTime(synth.lfo.amp * 2200, startTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(lpf.frequency);
    } else if (synth.lfo.target === "gain") {
      lfoGain.gain.setValueAtTime(synth.lfo.amp * 0.25, startTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(amp.gain);
    }
    lfoOsc.start(startTime);
    lfoOsc.stop(stopTime);
  }

  // Multi-oscillator stack
  const oscs = synth.oscillators.length > 0 ? synth.oscillators : [
    { id: "fallback", order: 0, type: "sawtooth" as const, detune: 0, fine: 0, pan: 0, gain: 0.8 },
  ];
  const norm = 1 / Math.sqrt(oscs.length);

  for (const spec of oscs) {
    if (spec.gain <= 0.001) continue;
    const osc = ctx.createOscillator();
    osc.type = spec.type;
    const oscFreq = baseFreq * Math.pow(2, spec.detune / 12);
    osc.frequency.setValueAtTime(oscFreq, startTime);
    osc.detune.setValueAtTime(spec.fine, startTime);

    if (lfoOsc && lfoGain && synth.lfo.target === "pitch") {
      lfoGain.gain.setValueAtTime(synth.lfo.amp * 40, startTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(osc.detune);
    }

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(spec.gain * norm, startTime);

    if (Math.abs(spec.pan) > 0.01) {
      const oPan = ctx.createStereoPanner();
      oPan.pan.setValueAtTime(spec.pan, startTime);
      osc.connect(oGain);
      oGain.connect(oPan);
      oPan.connect(lpf);
    } else {
      osc.connect(oGain);
      oGain.connect(lpf);
    }

    osc.start(startTime);
    osc.stop(stopTime);
  }
}

/** Build a channel strip + ordered effects rack into a target destination node. */
function buildChannelGraph(
  ctx: BaseAudioContext,
  channel: GsChannel,
  effects: GsEffect[],
  song: GsSong,
  output: AudioNode,
  reverbCache: Map<number, AudioBuffer>,
): { input: GainNode; analyser: AnalyserNode | null } {
  const input = ctx.createGain();
  let current: AudioNode = input;

  const activeEffects = effects
    .filter((fx) => fx.dest === channel.id && fx.toggle)
    .sort((a, b) => a.order - b.order);

  for (const fx of activeEffects) {
    const mix = Math.max(0, Math.min(1, fx.data.mix ?? 0.5));
    if (fx.type === "filter") {
      const filt = ctx.createBiquadFilter();
      filt.type = fx.data.filterType ?? "lowpass";
      filt.frequency.value = fx.data.frequency ?? 2400;
      filt.Q.value = fx.data.Q ?? 1.5;
      filt.gain.value = fx.data.gain ?? 0;
      current.connect(filt);
      current = filt;
    } else if (fx.type === "distortion") {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      shaper.curve = createDistortionCurve(fx.data.drive ?? 0.35);
      shaper.oversample = "2x";
      dry.gain.value = 1 - mix * 0.6;
      wet.gain.value = mix;
      current.connect(dry);
      dry.connect(merge);
      current.connect(shaper);
      shaper.connect(wet);
      wet.connect(merge);
      current = merge;
    } else if (fx.type === "delay") {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const delay = ctx.createDelay(2.0);
      const fb = ctx.createGain();
      delay.delayTime.value = Math.max(0.02, Math.min(1.8, fx.data.delayTime ?? 0.32));
      fb.gain.value = Math.max(0, Math.min(0.85, fx.data.feedback ?? 0.35));
      dry.gain.value = 1;
      wet.gain.value = mix;
      current.connect(dry);
      dry.connect(merge);
      current.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(merge);
      current = merge;
    } else if (fx.type === "reverb") {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const conv = ctx.createConvolver();
      const key = Math.round((fx.data.decay ?? 2.2) * 10);
      let ir = reverbCache.get(key);
      if (!ir) {
        ir = createReverbImpulse(ctx, (fx.data.decay ?? 2.2));
        reverbCache.set(key, ir);
      }
      conv.buffer = ir;
      dry.gain.value = 1;
      wet.gain.value = mix;
      current.connect(dry);
      dry.connect(merge);
      current.connect(conv);
      conv.connect(wet);
      wet.connect(merge);
      current = merge;
    }
  }

  const chGain = ctx.createGain();
  chGain.gain.value = isChannelAudible(song, channel.id) ? channel.gain : 0;

  const chPan = ctx.createStereoPanner();
  chPan.pan.value = channel.pan;

  current.connect(chGain);
  chGain.connect(chPan);

  let tailNode: AudioNode = chPan;
  if (channel.id === "main" && "createDynamicsCompressor" in ctx) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;
    chPan.connect(comp);
    tailNode = comp;
  }

  let analyser: AnalyserNode | null = null;
  if ("createAnalyser" in ctx && !(ctx instanceof OfflineAudioContext)) {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.75;
    tailNode.connect(analyser);
    analyser.connect(output);
  } else {
    tailNode.connect(output);
  }

  return { input, analyser };
}

/** Collect all notes falling in [windowStartBeat, windowEndBeat) in song or pattern mode. */
export function collectNotesInWindow(
  song: GsSong,
  mode: DawPlaybackMode,
  activePatternId: string,
  fromBeat: number,
  toBeat: number,
): Array<{ pattern: GsPattern; key: GsKey; beatOffset: number }> {
  const out: Array<{ pattern: GsPattern; key: GsKey; beatOffset: number }> = [];

  if (mode === "pattern") {
    const pat = song.patterns[activePatternId];
    if (!pat || pat.duration <= 0) return out;
    for (const k of Object.values(pat.keys)) {
      if (k.when >= fromBeat && k.when < toBeat) {
        out.push({ pattern: pat, key: k, beatOffset: k.when - fromBeat });
      }
    }
    return out;
  }

  // Song mode: iterate unmuted tracks and their arranged blocks
  for (const blk of Object.values(song.blocks)) {
    const track = song.tracks[blk.trackId];
    if (!track || !track.toggle) continue;
    const pat = song.patterns[blk.patternId];
    if (!pat || pat.duration <= 0) continue;

    const blkEnd = blk.when + blk.duration;
    if (blkEnd <= fromBeat || blk.when >= toBeat) continue;

    for (let rep = 0; rep < blk.duration; rep += pat.duration) {
      for (const k of Object.values(pat.keys)) {
        const localBeat = rep + k.when - blk.offset;
        if (localBeat < 0 || localBeat >= blk.duration) continue;
        const absBeat = blk.when + localBeat;
        if (absBeat >= fromBeat && absBeat < toBeat) {
          out.push({ pattern: pat, key: k, beatOffset: absBeat - fromBeat });
        }
      }
    }
  }

  return out;
}

class GridSoundAudioEngine {
  private ctx: AudioContext | null = null;
  private song: GsSong | null = null;
  private channelInputs = new Map<string, GainNode>();
  private channelAnalysers = new Map<string, AnalyserNode>();
  private reverbCache = new Map<number, AudioBuffer>();

  private playing = false;
  private mode: DawPlaybackMode = "song";
  private activePatternId = "";
  private currentBeat = 0;
  private nextScheduleTime = 0;
  private schedulerTimer: number | null = null;
  private onBeatListeners = new Set<(beat: number) => void>();

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private rebuildMixerGraph(): void {
    if (!this.ctx || !this.song) return;
    // Disconnect previous inputs cleanly
    for (const node of this.channelInputs.values()) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.channelInputs.clear();
    this.channelAnalysers.clear();

    const song = this.song;
    const effects = Object.values(song.effects);
    const mainChannel = song.channels.main;
    if (!mainChannel) return;

    const mainBuilt = buildChannelGraph(
      this.ctx,
      mainChannel,
      effects,
      song,
      this.ctx.destination,
      this.reverbCache,
    );
    this.channelInputs.set("main", mainBuilt.input);
    if (mainBuilt.analyser) this.channelAnalysers.set("main", mainBuilt.analyser);

    for (const ch of Object.values(song.channels)) {
      if (ch.id === "main") continue;
      const built = buildChannelGraph(
        this.ctx,
        ch,
        effects,
        song,
        mainBuilt.input,
        this.reverbCache,
      );
      this.channelInputs.set(ch.id, built.input);
      if (built.analyser) this.channelAnalysers.set(ch.id, built.analyser);
    }
  }

  syncSong(song: GsSong): void {
    this.song = song;
    if (this.ctx) {
      this.rebuildMixerGraph();
    }
  }

  setMode(mode: DawPlaybackMode, activePatternId: string): void {
    this.mode = mode;
    this.activePatternId = activePatternId;
  }

  setBeat(beat: number): void {
    this.currentBeat = Math.max(0, beat);
    this.emitBeat(this.currentBeat);
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getBeat(): number {
    return this.currentBeat;
  }

  subscribeBeat(cb: (beat: number) => void): () => void {
    this.onBeatListeners.add(cb);
    return () => this.onBeatListeners.delete(cb);
  }

  private emitBeat(beat: number): void {
    for (const cb of this.onBeatListeners) cb(beat);
  }

  getChannelAnalyser(channelId: string): AnalyserNode | null {
    return this.channelAnalysers.get(channelId) ?? null;
  }

  getChannelPeak(channelId: string): number {
    const an = this.channelAnalysers.get(channelId);
    if (!an) return 0;
    const buf = new Uint8Array(an.frequencyBinCount);
    an.getByteTimeDomainData(buf);
    let maxDev = 0;
    for (let i = 0; i < buf.length; i++) {
      const dev = Math.abs((buf[i]! - 128) / 128);
      if (dev > maxDev) maxDev = dev;
    }
    return Math.min(1, maxDev * 1.45);
  }

  /** Instant preview of a note or drum hit when editing Piano Roll or Synth Lab. */
  audition(
    song: GsSong,
    opts: { type: "synth" | "drums"; synthId: string; dest: string; midi: number; gain?: number },
  ): void {
    const ctx = this.ensureContext();
    if (!this.song || this.channelInputs.size === 0) {
      this.song = song;
      this.rebuildMixerGraph();
    }
    const target = this.channelInputs.get(opts.dest) ?? this.channelInputs.get("main") ?? ctx.destination;
    const fakeKey: GsKey = {
      id: "audition",
      key: opts.midi,
      when: 0,
      duration: 0.5,
      gain: opts.gain ?? 0.85,
      pan: 0,
      lowpass: 1,
      highpass: 0,
    };
    const now = ctx.currentTime + 0.005;
    if (opts.type === "drums") {
      triggerDrumVoice(ctx, target, fakeKey, now);
    } else {
      const syn = song.synths[opts.synthId] ?? Object.values(song.synths)[0];
      if (syn) triggerSynthVoice(ctx, target, syn, fakeKey, now, 0.38);
    }
  }

  start(song: GsSong, mode: DawPlaybackMode, activePatternId: string, startBeat?: number): void {
    const ctx = this.ensureContext();
    this.song = song;
    this.mode = mode;
    this.activePatternId = activePatternId;
    this.rebuildMixerGraph();

    if (startBeat !== undefined) {
      this.currentBeat = Math.max(0, startBeat);
    } else if (mode === "pattern") {
      this.currentBeat = 0;
    } else if (song.loopA !== null && this.currentBeat < song.loopA) {
      this.currentBeat = song.loopA;
    }

    this.playing = true;
    this.nextScheduleTime = ctx.currentTime + 0.025;

    if (this.schedulerTimer !== null) window.clearInterval(this.schedulerTimer);
    this.schedulerTimer = window.setInterval(() => this.tickScheduler(), 25);
  }

  stop(): void {
    this.playing = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.currentBeat = this.song?.loopA ?? 0;
    this.emitBeat(this.currentBeat);
  }

  private tickScheduler(): void {
    if (!this.playing || !this.ctx || !this.song) return;
    const song = this.song;
    const lookaheadSec = 0.11;
    const stepBeats = 0.125; // 32nd-note grid precision
    const secPerBeat = 60 / Math.max(60, song.bpm);

    const patDuration = song.patterns[this.activePatternId]?.duration ?? 4;
    const loopStart = this.mode === "pattern" ? 0 : (song.loopA ?? 0);
    const loopEnd =
      this.mode === "pattern"
        ? Math.max(1, patDuration)
        : Math.max(4, song.loopB ?? song.duration);

    while (this.nextScheduleTime < this.ctx.currentTime + lookaheadSec) {
      const fromBeat = this.currentBeat;
      const toBeat = fromBeat + stepBeats;

      const hits = collectNotesInWindow(song, this.mode, this.activePatternId, fromBeat, toBeat);
      for (const hit of hits) {
        const destNode =
          this.channelInputs.get(hit.pattern.dest) ??
          this.channelInputs.get("main") ??
          this.ctx.destination;
        const whenSec = this.nextScheduleTime + hit.beatOffset * secPerBeat;
        const durSec = Math.max(0.04, hit.key.duration * secPerBeat);

        if (hit.pattern.type === "drums") {
          triggerDrumVoice(this.ctx, destNode, hit.key, whenSec);
        } else {
          const syn = song.synths[hit.pattern.synthId];
          if (syn) triggerSynthVoice(this.ctx, destNode, syn, hit.key, whenSec, durSec);
        }
      }

      this.currentBeat += stepBeats;
      if (this.currentBeat >= loopEnd) {
        this.currentBeat = loopStart;
      }
      this.nextScheduleTime += stepBeats * secPerBeat;
      this.emitBeat(this.currentBeat);
    }
  }

  /** Bounce the entire GridSound song arrangement offline to a stereo 16-bit PCM WAV file. */
  async renderSongToWav(song: GsSong): Promise<ArrayBuffer> {
    const sampleRate = 44100;
    const secPerBeat = 60 / Math.max(60, song.bpm);
    const totalBeats = Math.max(4, song.loopB ?? song.duration);
    const startBeat = song.loopA ?? 0;
    const spanBeats = Math.max(4, totalBeats - startBeat);
    const totalSec = spanBeats * secPerBeat + 1.5; // +1.5s reverb/release tail

    const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * totalSec), sampleRate);
    const irCache = new Map<number, AudioBuffer>();
    const inputs = new Map<string, GainNode>();
    const effects = Object.values(song.effects);

    const mainCh = song.channels.main!;
    const mainBuilt = buildChannelGraph(offline, mainCh, effects, song, offline.destination, irCache);
    inputs.set("main", mainBuilt.input);

    for (const ch of Object.values(song.channels)) {
      if (ch.id === "main") continue;
      const built = buildChannelGraph(offline, ch, effects, song, mainBuilt.input, irCache);
      inputs.set(ch.id, built.input);
    }

    const hits = collectNotesInWindow(song, "song", "", startBeat, startBeat + spanBeats);
    const scheduled: ScheduledNote[] = hits.map((h) => ({
      pattern: h.pattern,
      key: h.key,
      timeSec: 0.02 + h.beatOffset * secPerBeat,
      durationSec: Math.max(0.04, h.key.duration * secPerBeat),
    }));

    for (const ev of scheduled) {
      const target = inputs.get(ev.pattern.dest) ?? mainBuilt.input;
      if (ev.pattern.type === "drums") {
        triggerDrumVoice(offline, target, ev.key, ev.timeSec);
      } else {
        const syn = song.synths[ev.pattern.synthId];
        if (syn) triggerSynthVoice(offline, target, syn, ev.key, ev.timeSec, ev.durationSec);
      }
    }

    const rendered = await offline.startRendering();
    return encodeWav(rendered);
  }
}

export const dawAudioEngine = new GridSoundAudioEngine();
