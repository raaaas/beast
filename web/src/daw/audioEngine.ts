import {
  claimAudioFocus,
  createSoftLimiterCurve,
  registerAudioEngine,
} from "../audio/coordinator";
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

type VoiceStopFn = (atSec: number) => void;

interface EffectLiveHandle {
  id: string;
  type: GsEffect["type"];
  filter?: BiquadFilterNode;
  shaper?: WaveShaperNode;
  dry?: GainNode;
  wet?: GainNode;
  delay?: DelayNode;
  delayR?: DelayNode;
  feedback?: GainNode;
  feedbackR?: GainNode;
}

interface ChannelLiveHandle {
  id: string;
  input: GainNode;
  sidechain: GainNode;
  chGain: GainNode;
  chPan: StereoPannerNode;
  analyser: AnalyserNode | null;
  effects: EffectLiveHandle[];
}

// Cached analog saturation curves (avoids per-voice allocation)
const WARM_SAT_CURVE = createAnalogSaturationCurve(1.65, 0.08);
const KICK_SAT_CURVE = createAnalogSaturationCurve(2.5, 0.05);

function createAnalogSaturationCurve(drive: number, asym = 0.06): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(n);
  const k = Math.max(0.2, drive);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const biased = x + asym * (1 - x * x);
    curve[i] = Math.tanh(biased * k) / norm;
  }
  return curve;
}

function createDistortionCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(n);
  const k = 1 + Math.max(0, Math.min(1, drive)) * 28;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

/**
 * Lush damped studio hall reverb impulse response:
 * 22ms pre-delay, warm stereo early reflections, and time-varying lowpass damping
 * (4.2kHz -> 850Hz) so tails bloom smoothly with zero harsh white-noise static.
 */
function createReverbImpulse(ctx: BaseAudioContext, decaySec = 2.4): AudioBuffer {
  const duration = Math.max(0.5, Math.min(5.5, decaySec));
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * duration);
  const preDelaySamples = Math.min(Math.floor(sr * 0.022), Math.floor(length * 0.08));
  const buffer = ctx.createBuffer(2, length, sr);

  const earlyTaps = [
    { ms: 13, gainL: 0.34, gainR: 0.12 },
    { ms: 24, gainL: 0.14, gainR: 0.32 },
    { ms: 37, gainL: 0.24, gainR: 0.21 },
    { ms: 53, gainL: 0.16, gainR: 0.26 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let seed = 1337 + ch * 7919;
    let lpState = 0;

    // Early reflections
    for (const tap of earlyTaps) {
      const idx = Math.floor((tap.ms / 1000) * sr);
      if (idx >= 0 && idx < length) {
        data[idx] = (data[idx] ?? 0) + (ch === 0 ? tap.gainL : tap.gainR);
      }
    }

    // Damped diffuse tail after pre-delay
    const tailLen = Math.max(1, length - preDelaySamples);
    for (let i = preDelaySamples; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 2147483647) * 2 - 1;
      const progress = (i - preDelaySamples) / tailLen;
      // Smooth fade-in over first 35ms of tail to avoid slapback harshness
      const attackEnv = Math.min(1, (i - preDelaySamples) / Math.max(1, sr * 0.035));
      const decayEnv = Math.pow(1 - progress, 2.55);
      // Dynamic lowpass damping: 4200Hz at start -> 850Hz at tail end
      const cutoff = 4200 * Math.pow(0.2, progress);
      const alpha = Math.min(0.95, Math.max(0.04, (2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff)));
      lpState = lpState + alpha * (white - lpState);
      data[i] = (data[i] ?? 0) + lpState * attackEnv * decayEnv * 0.85;
    }
  }
  return buffer;
}

// Reusable cached noise buffer per AudioContext (avoid regenerating random buffers on every drum hit)
const NOISE_BUFFER_CACHE = new WeakMap<BaseAudioContext, AudioBuffer>();

function getStudioNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = NOISE_BUFFER_CACHE.get(ctx);
  if (existing) return existing;
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 4201 + ch * 104729;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 2147483647) * 2 - 1;
    }
  }
  NOISE_BUFFER_CACHE.set(ctx, buf);
  return buf;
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

/** Determine natural kick-sidechain ducking depth by channel role (1 = no ducking). */
function getSidechainFloor(channelId: string): number {
  const id = channelId.toLowerCase();
  if (id === "main" || id.includes("drum") || id.includes("perc")) return 1.0;
  if (id.includes("bass") || id.includes("sub")) return 0.24;
  if (id.includes("pad") || id.includes("atmos") || id.includes("chord")) return 0.36;
  if (id.includes("arp") || id.includes("pluck")) return 0.56;
  return 0.68;
}

/** Schedule a crisp musical sidechain pump on a channel bus when a kick triggers. */
function scheduleSidechainDuck(
  sidechainNode: GainNode,
  channelId: string,
  kickTimeSec: number,
  secPerBeat: number,
  kickGain: number,
): void {
  const floor = getSidechainFloor(channelId);
  if (floor >= 0.99) return;
  const intensity = Math.max(0.35, Math.min(1, kickGain));
  const duckLevel = 1 - (1 - floor) * intensity;
  const releaseSec = Math.max(0.11, Math.min(0.28, secPerBeat * 0.42));

  try {
    const g = sidechainNode.gain;
    g.setValueAtTime(1.0, kickTimeSec);
    g.linearRampToValueAtTime(duckLevel, kickTimeSec + 0.008);
    g.exponentialRampToValueAtTime(1.0, kickTimeSec + releaseSec);
  } catch {
    // ignore overlapping schedule edge cases
  }
}

/**
 * Pure structural signature of the mixer graph. Note/block/BPM/gain/pan edits
 * produce the SAME signature so live audio is never disconnected during editing.
 */
export function computeMixerTopologySignature(song: GsSong): string {
  const channelIds = Object.keys(song.channels).sort().join(",");
  const fxSig = Object.values(song.effects)
    .filter((fx) => fx.toggle)
    .sort((a, b) => a.dest.localeCompare(b.dest) || a.order - b.order || a.id.localeCompare(b.id))
    .map((fx) => {
      const irKey = fx.type === "reverb" ? Math.round((fx.data.decay ?? 2.4) * 10) : 0;
      return `${fx.id}:${fx.dest}:${fx.type}:${fx.order}:${irKey}`;
    })
    .join("|");
  return `${channelIds}::${fxSig}`;
}

/** Clamp a beat position cleanly into valid bounds for the active playback mode. */
export function clampBeatForMode(
  song: GsSong,
  mode: DawPlaybackMode,
  activePatternId: string,
  beat: number,
): number {
  const safe = Number.isFinite(beat) ? Math.max(0, beat) : 0;
  if (mode === "pattern") {
    const patDur = Math.max(1, song.patterns[activePatternId]?.duration ?? 4);
    return safe >= patDur ? safe % patDur : safe;
  }
  const loopStart = song.loopA ?? 0;
  const loopEnd = Math.max(4, song.loopB ?? song.duration);
  if (safe < loopStart || safe >= loopEnd) return loopStart;
  return safe;
}

/**
 * Studio-grade multi-layered drum & percussion voice engine:
 * Analog club kick with saturated chest & beater transient, multi-tap natural handclap,
 * acoustic-layered snare, authentic 6-partial metallic 909 hi-hats/ride, and organic rim/shaker.
 */
function triggerDrumVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  key: GsKey,
  startTime: number,
  activeVoices?: Set<VoiceStopFn>,
): void {
  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(Math.max(-1, Math.min(1, key.pan)), startTime);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(Math.max(0.05, key.gain * 0.92), startTime);
  amp.connect(pan);
  pan.connect(dest);

  const sources: AudioScheduledSourceNode[] = [];
  const registerVoice = (primary: AudioScheduledSourceNode) => {
    if (!activeVoices) return;
    let cleaned = false;
    const stopFn: VoiceStopFn = (atSec: number) => {
      if (cleaned) return;
      cleaned = true;
      activeVoices.delete(stopFn);
      try {
        amp.gain.cancelScheduledValues(atSec);
        amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), atSec);
        amp.gain.exponentialRampToValueAtTime(0.0001, atSec + 0.015);
        for (const src of sources) {
          try {
            src.stop(atSec + 0.02);
          } catch {
            // already stopped
          }
        }
      } catch {
        // ignore
      }
    };
    activeVoices.add(stopFn);
    primary.onended = () => {
      if (cleaned) return;
      cleaned = true;
      activeVoices.delete(stopFn);
      try {
        amp.disconnect();
        pan.disconnect();
      } catch {
        // ignore
      }
    };
  };

  const midi = key.key;
  const tone = Math.max(0.15, Math.min(1, key.lowpass));

  if (midi <= 37) {
    // Studio Club Kick: warm saturated sub-body + chest punch + natural acoustic beater transient
    const tailSec = 0.25 + (1 - tone) * 0.1;
    const kickBus = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = KICK_SAT_CURVE;
    shaper.oversample = "2x";
    const kLp = ctx.createBiquadFilter();
    kLp.type = "lowpass";
    kLp.frequency.setValueAtTime(2200 + tone * 5800, startTime);
    kickBus.connect(shaper);
    shaper.connect(kLp);
    kLp.connect(amp);

    // Layer 1: Phase-locked sub sine body
    const subOsc = ctx.createOscillator();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(162 + tone * 44, startTime);
    subOsc.frequency.exponentialRampToValueAtTime(50, startTime + 0.032);
    subOsc.frequency.exponentialRampToValueAtTime(41, startTime + tailSec * 0.88);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, startTime);
    subGain.gain.linearRampToValueAtTime(1.12, startTime + 0.0025);
    subGain.gain.setValueAtTime(0.94, startTime + 0.035);
    subGain.gain.exponentialRampToValueAtTime(0.0008, startTime + tailSec);
    subOsc.connect(subGain);
    subGain.connect(kickBus);

    // Layer 2: Warm chest punch (110Hz -> 62Hz short body)
    const chestOsc = ctx.createOscillator();
    chestOsc.type = "triangle";
    chestOsc.frequency.setValueAtTime(135, startTime);
    chestOsc.frequency.exponentialRampToValueAtTime(60, startTime + 0.045);
    const chestGain = ctx.createGain();
    chestGain.gain.setValueAtTime(0.42 * tone, startTime);
    chestGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.058);
    chestOsc.connect(chestGain);
    chestGain.connect(kickBus);

    // Layer 3: Natural filtered beater transient (not a synthetic beep)
    const beaterNoise = ctx.createBufferSource();
    beaterNoise.buffer = getStudioNoiseBuffer(ctx);
    const beaterBp = ctx.createBiquadFilter();
    beaterBp.type = "bandpass";
    beaterBp.frequency.setValueAtTime(2600 + tone * 1400, startTime);
    beaterBp.Q.setValueAtTime(1.3, startTime);
    const beaterGain = ctx.createGain();
    beaterGain.gain.setValueAtTime(0.32 * tone, startTime);
    beaterGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.011);
    beaterNoise.connect(beaterBp);
    beaterBp.connect(beaterGain);
    beaterGain.connect(amp);

    sources.push(subOsc, chestOsc, beaterNoise);
    registerVoice(subOsc);
    subOsc.start(startTime);
    subOsc.stop(startTime + tailSec + 0.03);
    chestOsc.start(startTime);
    chestOsc.stop(startTime + 0.07);
    beaterNoise.start(startTime, 0, 0.02);
    return;
  }

  if (midi === 45) {
    // Warm Studio Floor Tom
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(152, startTime);
    osc.frequency.exponentialRampToValueAtTime(74, startTime + 0.19);
    const shaper = ctx.createWaveShaper();
    shaper.curve = WARM_SAT_CURVE;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.86, startTime + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.28);
    osc.connect(shaper);
    shaper.connect(g);
    g.connect(amp);
    sources.push(osc);
    registerVoice(osc);
    osc.start(startTime);
    osc.stop(startTime + 0.3);
    return;
  }

  if (midi === 49) {
    // Organic Studio Wooden Rimshot + Cabasa Micro-Shaker (replaces retro FM laser zap)
    const rimOsc = ctx.createOscillator();
    rimOsc.type = "triangle";
    rimOsc.frequency.setValueAtTime(1580 * (0.78 + tone * 0.35), startTime);
    rimOsc.frequency.exponentialRampToValueAtTime(480, startTime + 0.024);
    const rimBp = ctx.createBiquadFilter();
    rimBp.type = "bandpass";
    rimBp.frequency.setValueAtTime(1750, startTime);
    rimBp.Q.setValueAtTime(2.6, startTime);
    const rimGain = ctx.createGain();
    rimGain.gain.setValueAtTime(0.68, startTime);
    rimGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.042);
    rimOsc.connect(rimBp);
    rimBp.connect(rimGain);
    rimGain.connect(amp);

    const shaker = ctx.createBufferSource();
    shaker.buffer = getStudioNoiseBuffer(ctx);
    const shFilt = ctx.createBiquadFilter();
    shFilt.type = "bandpass";
    shFilt.frequency.setValueAtTime(5600 + tone * 1800, startTime);
    shFilt.Q.setValueAtTime(1.5, startTime);
    const shGain = ctx.createGain();
    shGain.gain.setValueAtTime(0.001, startTime);
    shGain.gain.linearRampToValueAtTime(0.38, startTime + 0.012);
    shGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.075);
    shaker.connect(shFilt);
    shFilt.connect(shGain);
    shGain.connect(amp);

    sources.push(rimOsc, shaker);
    registerVoice(shaker);
    rimOsc.start(startTime);
    rimOsc.stop(startTime + 0.055);
    shaker.start(startTime, 0.15, 0.09);
    return;
  }

  if (midi === 42 || midi === 46 || midi === 51) {
    // Authentic 6-partial metallic 909/808 cymbal cluster + silky air shimmer (Closed Hat / Open Hat / Ride)
    const dur = midi === 51 ? 0.42 : midi === 46 ? 0.31 : 0.052;
    const metalBus = ctx.createGain();
    metalBus.gain.setValueAtTime(0.24, startTime);

    const ratios = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
    const pitchMul = midi === 51 ? 1.18 : 1.0;
    for (const f of ratios) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.setValueAtTime(f * pitchMul, startTime);
      o.connect(metalBus);
      sources.push(o);
      o.start(startTime);
      o.stop(startTime + dur + 0.02);
    }

    const metalHp = ctx.createBiquadFilter();
    metalHp.type = "highpass";
    metalHp.frequency.setValueAtTime(midi === 51 ? 5800 : 7400, startTime);
    const metalBp = ctx.createBiquadFilter();
    metalBp.type = "bandpass";
    metalBp.frequency.setValueAtTime(midi === 51 ? 7600 : 9800, startTime);
    metalBp.Q.setValueAtTime(0.9, startTime);

    // Subtle silky air layer blended in
    const air = ctx.createBufferSource();
    air.buffer = getStudioNoiseBuffer(ctx);
    const airHp = ctx.createBiquadFilter();
    airHp.type = "highpass";
    airHp.frequency.setValueAtTime(8800, startTime);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.26, startTime);

    const hatEnv = ctx.createGain();
    const peak = midi === 42 ? 0.56 : midi === 51 ? 0.48 : 0.64;
    hatEnv.gain.setValueAtTime(0.001, startTime);
    hatEnv.gain.linearRampToValueAtTime(peak, startTime + 0.002);
    hatEnv.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    metalBus.connect(metalHp);
    metalHp.connect(metalBp);
    metalBp.connect(hatEnv);
    air.connect(airHp);
    airHp.connect(airGain);
    airGain.connect(hatEnv);
    hatEnv.connect(amp);

    sources.push(air);
    registerVoice(air);
    air.start(startTime, (midi * 0.07) % 0.6, dur + 0.02);
    return;
  }

  if (midi === 39) {
    // Natural Studio Handclap: 4 micro-staggered organic palm hits + formant stereo room bloom
    const dur = 0.24;
    const noise = ctx.createBufferSource();
    noise.buffer = getStudioNoiseBuffer(ctx);

    const bp1 = ctx.createBiquadFilter();
    bp1.type = "bandpass";
    bp1.frequency.setValueAtTime(1180, startTime);
    bp1.Q.setValueAtTime(1.6, startTime);

    const bp2 = ctx.createBiquadFilter();
    bp2.type = "bandpass";
    bp2.frequency.setValueAtTime(2420, startTime);
    bp2.Q.setValueAtTime(1.2, startTime);

    const cEnv = ctx.createGain();
    cEnv.gain.setValueAtTime(0.001, startTime);
    cEnv.gain.linearRampToValueAtTime(0.86, startTime + 0.002);
    cEnv.gain.exponentialRampToValueAtTime(0.14, startTime + 0.011);
    cEnv.gain.linearRampToValueAtTime(0.82, startTime + 0.014);
    cEnv.gain.exponentialRampToValueAtTime(0.14, startTime + 0.023);
    cEnv.gain.linearRampToValueAtTime(0.92, startTime + 0.027);
    cEnv.gain.exponentialRampToValueAtTime(0.22, startTime + 0.036);
    cEnv.gain.linearRampToValueAtTime(0.76, startTime + 0.04);
    cEnv.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(6200, startTime);

    noise.connect(bp1);
    noise.connect(bp2);
    bp1.connect(cEnv);
    bp2.connect(cEnv);
    cEnv.connect(lp);
    lp.connect(amp);

    sources.push(noise);
    registerVoice(noise);
    noise.start(startTime, 0.25, dur + 0.03);
    return;
  }

  // Acoustic-Layered Studio Snare (MIDI 38 or fallback)
  const dur = 0.2;
  const wireNoise = ctx.createBufferSource();
  wireNoise.buffer = getStudioNoiseBuffer(ctx);
  const wireBp = ctx.createBiquadFilter();
  wireBp.type = "bandpass";
  wireBp.frequency.setValueAtTime(2800, startTime);
  wireBp.Q.setValueAtTime(0.75, startTime);
  const wireHp = ctx.createBiquadFilter();
  wireHp.type = "highpass";
  wireHp.frequency.setValueAtTime(1150, startTime);
  const wireGain = ctx.createGain();
  wireGain.gain.setValueAtTime(0.001, startTime);
  wireGain.gain.linearRampToValueAtTime(0.72, startTime + 0.002);
  wireGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
  wireNoise.connect(wireBp);
  wireBp.connect(wireHp);
  wireHp.connect(wireGain);
  wireGain.connect(amp);

  // Dual shell body tones
  const shell1 = ctx.createOscillator();
  shell1.type = "triangle";
  shell1.frequency.setValueAtTime(208, startTime);
  shell1.frequency.exponentialRampToValueAtTime(132, startTime + 0.055);
  const shellGain = ctx.createGain();
  shellGain.gain.setValueAtTime(0.68, startTime);
  shellGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.115);
  shell1.connect(shellGain);
  shellGain.connect(amp);

  sources.push(wireNoise, shell1);
  registerVoice(wireNoise);
  wireNoise.start(startTime, 0.4, dur + 0.03);
  shell1.start(startTime);
  shell1.stop(startTime + 0.13);
}

/**
 * Warm Analog Polyphonic Synth Voice Engine:
 * - Cascaded 24dB/oct dual-stage analog ladder lowpass filter (zero digital screech)
 * - Automatic stereo analog unison spread on melodic/pad/chord voices (tight mono on sub-bass)
 * - Soft harmonic saturation + anti-aliasing air control so every patch sounds rich and studio-grade
 */
function triggerSynthVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  synth: GsSynth,
  key: GsKey,
  startTime: number,
  durationSec: number,
  activeVoices?: Set<VoiceStopFn>,
): void {
  const baseFreq = midiToFreq(key.key);
  const isBassRegister = baseFreq < 115;
  const env = synth.env;
  const attack = Math.max(0.004, env.attack);
  const decay = Math.max(0.025, env.decay);
  const sustain = Math.max(0.001, env.sustain);
  const release = Math.max(0.025, env.release);
  const noteOffTime = startTime + Math.max(0.035, durationSec);
  const stopTime = noteOffTime + release + 0.04;

  // Check if patch uses raw square wave so we warm its top-end cleanly (no 8-bit Atari edge)
  const oscs =
    synth.oscillators.length > 0
      ? synth.oscillators
      : [{ id: "fallback", order: 0, type: "sawtooth" as const, detune: 0, fine: 0, pan: 0, gain: 0.8 }];
  const hasSquare = oscs.some((o) => o.type === "square" && o.gain > 0.05);

  // Cascaded 24dB/oct analog ladder filter (lpf1 -> lpf2)
  const lpf1 = ctx.createBiquadFilter();
  const lpf2 = ctx.createBiquadFilter();
  lpf1.type = "lowpass";
  lpf2.type = "lowpass";

  // Musical analog resonance: warm liquid sweep, never harsh ringing
  const musicalQ = Math.min(6.4, Math.max(0.55, synth.filter.resonance * 0.46));
  lpf1.Q.setValueAtTime(musicalQ, startTime);
  lpf2.Q.setValueAtTime(Math.min(2.2, 0.65 + musicalQ * 0.2), startTime);

  const keyLpScale = 0.16 + 0.84 * Math.max(0, Math.min(1, key.lowpass));
  const squareCap = hasSquare ? 0.78 : 1.0;
  const baseCut = Math.max(95, Math.min(11500, synth.filter.cutoff * keyLpScale * squareCap));
  const velBoost = 0.65 + 0.35 * Math.max(0.1, Math.min(1, key.gain));
  const peakCut = Math.max(
    baseCut,
    Math.min(13500, baseCut + synth.filter.envMod * 5200 * keyLpScale * velBoost * squareCap),
  );

  // Smooth slight filter attack prevents harsh transient click on plucks/pads
  const filterAttack = Math.min(attack * 0.5, 0.018);
  lpf1.frequency.setValueAtTime(Math.max(95, baseCut * 0.85), startTime);
  lpf1.frequency.exponentialRampToValueAtTime(peakCut, startTime + Math.max(0.004, filterAttack));
  lpf1.frequency.exponentialRampToValueAtTime(baseCut, startTime + filterAttack + Math.max(0.03, decay));

  lpf2.frequency.setValueAtTime(Math.min(14500, peakCut * 1.12), startTime);
  lpf2.frequency.exponentialRampToValueAtTime(
    Math.min(13000, baseCut * 1.18),
    startTime + filterAttack + Math.max(0.03, decay),
  );

  lpf1.connect(lpf2);
  let postFilter: AudioNode = lpf2;

  if (key.highpass > 0.02) {
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.setValueAtTime(45 + key.highpass * 2800, startTime);
    postFilter.connect(hpf);
    postFilter = hpf;
  }

  // Gentle analog tube saturation for warm harmonic density
  const sat = ctx.createWaveShaper();
  sat.curve = WARM_SAT_CURVE;
  postFilter.connect(sat);

  // Amplitude ADSR
  const amp = ctx.createGain();
  const peakGain = Math.max(0.02, key.gain * 0.33);
  amp.gain.setValueAtTime(0.0001, startTime);
  amp.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  amp.gain.exponentialRampToValueAtTime(
    Math.max(0.0005, peakGain * sustain),
    startTime + attack + decay,
  );
  amp.gain.setValueAtTime(Math.max(0.0005, peakGain * sustain), noteOffTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + release);

  // Per-note pan (keep deep bass tight mono)
  const voicePan = ctx.createStereoPanner();
  voicePan.pan.setValueAtTime(isBassRegister ? 0 : Math.max(-1, Math.min(1, key.pan)), startTime);

  sat.connect(amp);
  amp.connect(voicePan);
  voicePan.connect(dest);

  const sources: AudioScheduledSourceNode[] = [];

  // Optional LFO
  let lfoOsc: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  if (synth.lfo.toggle && synth.lfo.amp > 0.01) {
    lfoOsc = ctx.createOscillator();
    lfoOsc.type = synth.lfo.type === "square" ? "triangle" : synth.lfo.type;
    lfoOsc.frequency.setValueAtTime(synth.lfo.rate, startTime);
    lfoGain = ctx.createGain();
    if (synth.lfo.target === "cutoff") {
      lfoGain.gain.setValueAtTime(synth.lfo.amp * 1450, startTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(lpf1.frequency);
    } else if (synth.lfo.target === "gain") {
      lfoGain.gain.setValueAtTime(synth.lfo.amp * 0.2, startTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(amp.gain);
    }
    sources.push(lfoOsc);
    lfoOsc.start(startTime);
    lfoOsc.stop(stopTime);
  }

  // Multi-oscillator stack with warm stereo analog unison for melodic/chord/pad registers
  const enableUnison = !isBassRegister && oscs.length <= 3;
  const norm = 1 / Math.sqrt(oscs.length * (enableUnison ? 1.55 : 1));
  // Subtle analog pitch drift per note (deterministic from startTime + key so offline bounces match)
  const driftCents = (Math.sin(startTime * 13.7 + key.key * 3.1) * 1.8);

  let primaryOsc: OscillatorNode | null = null;
  for (const spec of oscs) {
    if (spec.gain <= 0.001) continue;
    const oscFreq = baseFreq * Math.pow(2, spec.detune / 12);
    const useTwin = enableUnison && (spec.type === "sawtooth" || spec.type === "triangle");

    const variants = useTwin
      ? [
          { fineOffset: -6.5, panOffset: -0.26, gainScale: 0.74 },
          { fineOffset: 6.5, panOffset: 0.26, gainScale: 0.74 },
        ]
      : [{ fineOffset: 0, panOffset: 0, gainScale: 1.0 }];

    for (const v of variants) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.setValueAtTime(oscFreq, startTime);
      osc.detune.setValueAtTime(spec.fine + v.fineOffset + driftCents, startTime);

      if (lfoOsc && lfoGain && synth.lfo.target === "pitch") {
        lfoGain.gain.setValueAtTime(synth.lfo.amp * 28, startTime);
        lfoOsc.connect(lfoGain);
        lfoGain.connect(osc.detune);
      }

      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(spec.gain * norm * v.gainScale, startTime);

      const finalPan = isBassRegister ? 0 : Math.max(-1, Math.min(1, spec.pan + v.panOffset));
      if (Math.abs(finalPan) > 0.01) {
        const oPan = ctx.createStereoPanner();
        oPan.pan.setValueAtTime(finalPan, startTime);
        osc.connect(oGain);
        oGain.connect(oPan);
        oPan.connect(lpf1);
      } else {
        osc.connect(oGain);
        oGain.connect(lpf1);
      }

      if (!primaryOsc) primaryOsc = osc;
      sources.push(osc);
      osc.start(startTime);
      osc.stop(stopTime);
    }
  }

  if (activeVoices && primaryOsc) {
    let cleaned = false;
    const stopFn: VoiceStopFn = (atSec: number) => {
      if (cleaned) return;
      cleaned = true;
      activeVoices.delete(stopFn);
      try {
        amp.gain.cancelScheduledValues(atSec);
        amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), atSec);
        amp.gain.exponentialRampToValueAtTime(0.0001, atSec + 0.018);
        for (const src of sources) {
          try {
            src.stop(atSec + 0.025);
          } catch {
            // already stopped
          }
        }
      } catch {
        // ignore
      }
    };
    activeVoices.add(stopFn);
    primaryOsc.onended = () => {
      if (cleaned) return;
      cleaned = true;
      activeVoices.delete(stopFn);
      try {
        amp.disconnect();
        voicePan.disconnect();
      } catch {
        // ignore
      }
    };
  }
}

/** Build a channel strip + studio effects rack + sidechain + mastering chain into a destination node. */
function buildChannelGraph(
  ctx: BaseAudioContext,
  channel: GsChannel,
  effects: GsEffect[],
  song: GsSong,
  output: AudioNode,
  reverbCache: Map<number, AudioBuffer>,
): ChannelLiveHandle {
  const input = ctx.createGain();
  let current: AudioNode = input;
  const effectHandles: EffectLiveHandle[] = [];

  const activeEffects = effects
    .filter((fx) => fx.dest === channel.id && fx.toggle)
    .sort((a, b) => a.order - b.order);

  for (const fx of activeEffects) {
    const mix = Math.max(0, Math.min(1, fx.data.mix ?? 0.5));
    if (fx.type === "filter") {
      const filt = ctx.createBiquadFilter();
      filt.type = fx.data.filterType ?? "lowpass";
      filt.frequency.value = fx.data.frequency ?? 2400;
      filt.Q.value = Math.min(8, fx.data.Q ?? 1.5);
      filt.gain.value = fx.data.gain ?? 0;
      current.connect(filt);
      current = filt;
      effectHandles.push({ id: fx.id, type: fx.type, filter: filt });
    } else if (fx.type === "distortion") {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      shaper.curve = createDistortionCurve(fx.data.drive ?? 0.35);
      shaper.oversample = "2x";
      // Smooth tone filter on wet drive so harmonics stay analog & warm
      const toneLp = ctx.createBiquadFilter();
      toneLp.type = "lowpass";
      toneLp.frequency.value = 6800;
      dry.gain.value = 1 - mix * 0.55;
      wet.gain.value = mix * 0.85;
      current.connect(dry);
      dry.connect(merge);
      current.connect(shaper);
      shaper.connect(toneLp);
      toneLp.connect(wet);
      wet.connect(merge);
      current = merge;
      effectHandles.push({ id: fx.id, type: fx.type, shaper, dry, wet });
    } else if (fx.type === "delay") {
      // Warm Stereo Ping-Pong Tape Echo with damped 2.8kHz feedback loop
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const t = Math.max(0.03, Math.min(1.6, fx.data.delayTime ?? 0.36));
      const fbVal = Math.max(0, Math.min(0.76, fx.data.feedback ?? 0.38));

      const delayL = ctx.createDelay(2.0);
      const delayR = ctx.createDelay(2.0);
      delayL.delayTime.value = t;
      delayR.delayTime.value = Math.min(1.8, t * 1.02);

      const tapeLpL = ctx.createBiquadFilter();
      tapeLpL.type = "lowpass";
      tapeLpL.frequency.value = 2800;
      const tapeHp = ctx.createBiquadFilter();
      tapeHp.type = "highpass";
      tapeHp.frequency.value = 220;

      const tapeLpR = ctx.createBiquadFilter();
      tapeLpR.type = "lowpass";
      tapeLpR.frequency.value = 2600;

      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = fbVal;
      fbR.gain.value = fbVal;

      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.68;
      panR.pan.value = 0.68;

      dry.gain.value = 1;
      wet.gain.value = mix;

      current.connect(dry);
      dry.connect(merge);

      // Ping-pong cross-feedback: input -> HPF -> delayL -> LPF -> panL -> wet, and delayL -> fbL -> delayR -> LPF -> panR -> wet & fbR -> delayL
      current.connect(tapeHp);
      tapeHp.connect(delayL);
      delayL.connect(tapeLpL);
      tapeLpL.connect(panL);
      panL.connect(wet);
      tapeLpL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(tapeLpR);
      tapeLpR.connect(panR);
      panR.connect(wet);
      tapeLpR.connect(fbR);
      fbR.connect(delayL);

      wet.connect(merge);
      current = merge;
      effectHandles.push({
        id: fx.id,
        type: fx.type,
        delay: delayL,
        delayR,
        feedback: fbL,
        feedbackR: fbR,
        dry,
        wet,
      });
    } else if (fx.type === "reverb") {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const merge = ctx.createGain();
      const preHp = ctx.createBiquadFilter();
      preHp.type = "highpass";
      preHp.frequency.value = 190;
      const conv = ctx.createConvolver();
      const key = Math.round((fx.data.decay ?? 2.4) * 10);
      let ir = reverbCache.get(key);
      if (!ir) {
        ir = createReverbImpulse(ctx, fx.data.decay ?? 2.4);
        reverbCache.set(key, ir);
      }
      conv.buffer = ir;
      dry.gain.value = 1;
      wet.gain.value = mix * 0.92;
      current.connect(dry);
      dry.connect(merge);
      current.connect(preHp);
      preHp.connect(conv);
      conv.connect(wet);
      wet.connect(merge);
      current = merge;
      effectHandles.push({ id: fx.id, type: fx.type, dry, wet });
    }
  }

  // Dedicated kick-sidechain pumping stage
  const sidechain = ctx.createGain();
  sidechain.gain.value = 1.0;

  const chGain = ctx.createGain();
  chGain.gain.value = isChannelAudible(song, channel.id) ? channel.gain : 0;

  const chPan = ctx.createStereoPanner();
  chPan.pan.value = channel.pan;

  current.connect(sidechain);
  sidechain.connect(chGain);
  chGain.connect(chPan);

  let tailNode: AudioNode = chPan;
  if (channel.id === "main" && "createDynamicsCompressor" in ctx) {
    // Commercial Studio Mastering Chain: Sub-Rumble HPF -> Warm Sub Shelf -> Mud Scoop -> Silky Air -> Glue Comp -> Limiter
    const subHp = ctx.createBiquadFilter();
    subHp.type = "highpass";
    subHp.frequency.value = 28;
    subHp.Q.value = 0.7;

    const warmLow = ctx.createBiquadFilter();
    warmLow.type = "lowshelf";
    warmLow.frequency.value = 64;
    warmLow.gain.value = 2.2;

    const mudDip = ctx.createBiquadFilter();
    mudDip.type = "peaking";
    mudDip.frequency.value = 285;
    mudDip.Q.value = 1.1;
    mudDip.gain.value = -1.6;

    const silkyAir = ctx.createBiquadFilter();
    silkyAir.type = "highshelf";
    silkyAir.frequency.value = 10200;
    silkyAir.gain.value = 1.8;

    const glueComp = ctx.createDynamicsCompressor();
    glueComp.threshold.value = -9;
    glueComp.knee.value = 14;
    glueComp.ratio.value = 2.8;
    glueComp.attack.value = 0.012;
    glueComp.release.value = 0.11;

    const makeup = ctx.createGain();
    makeup.gain.value = 1.18;

    const limiter = ctx.createWaveShaper();
    limiter.curve = createSoftLimiterCurve(1024);
    limiter.oversample = "2x";

    chPan.connect(subHp);
    subHp.connect(warmLow);
    warmLow.connect(mudDip);
    mudDip.connect(silkyAir);
    silkyAir.connect(glueComp);
    glueComp.connect(makeup);
    makeup.connect(limiter);
    tailNode = limiter;
  }

  let analyser: AnalyserNode | null = null;
  if ("createAnalyser" in ctx && !(ctx instanceof OfflineAudioContext)) {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    tailNode.connect(analyser);
    analyser.connect(output);
  } else {
    tailNode.connect(output);
  }

  return { id: channel.id, input, sidechain, chGain, chPan, analyser, effects: effectHandles };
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
  private channelHandles = new Map<string, ChannelLiveHandle>();
  private lastTopologySig = "";
  private reverbCache = new Map<number, AudioBuffer>();
  private activeVoices = new Set<VoiceStopFn>();

  private playing = false;
  private mode: DawPlaybackMode = "song";
  private activePatternId = "";
  private currentBeat = 0;
  private nextScheduleTime = 0;
  private schedulerTimer: number | null = null;
  private onBeatListeners = new Set<(beat: number) => void>();
  private onPlayingListeners = new Set<(playing: boolean) => void>();

  constructor() {
    registerAudioEngine("daw", () => this.stop());
  }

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

  private fadeOutActiveVoices(): void {
    if (!this.ctx || this.activeVoices.size === 0) return;
    const now = this.ctx.currentTime;
    for (const stopFn of [...this.activeVoices]) {
      stopFn(now);
    }
    this.activeVoices.clear();
  }

  private updateMixerParamsInPlace(song: GsSong): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const [channelId, handle] of this.channelHandles.entries()) {
      const ch = song.channels[channelId];
      if (!ch) continue;
      const targetGain = isChannelAudible(song, channelId) ? ch.gain : 0;
      handle.chGain.gain.setTargetAtTime(targetGain, now, 0.015);
      handle.chPan.pan.setTargetAtTime(ch.pan, now, 0.015);

      for (const fxHandle of handle.effects) {
        const fx = song.effects[fxHandle.id];
        if (!fx) continue;
        const mix = Math.max(0, Math.min(1, fx.data.mix ?? 0.5));
        if (fxHandle.type === "filter" && fxHandle.filter) {
          fxHandle.filter.type = fx.data.filterType ?? "lowpass";
          fxHandle.filter.frequency.setTargetAtTime(fx.data.frequency ?? 2400, now, 0.015);
          fxHandle.filter.Q.setTargetAtTime(Math.min(8, fx.data.Q ?? 1.5), now, 0.015);
          fxHandle.filter.gain.setTargetAtTime(fx.data.gain ?? 0, now, 0.015);
        } else if (fxHandle.type === "distortion" && fxHandle.shaper && fxHandle.dry && fxHandle.wet) {
          fxHandle.shaper.curve = createDistortionCurve(fx.data.drive ?? 0.35);
          fxHandle.dry.gain.setTargetAtTime(1 - mix * 0.55, now, 0.015);
          fxHandle.wet.gain.setTargetAtTime(mix * 0.85, now, 0.015);
        } else if (
          fxHandle.type === "delay" &&
          fxHandle.delay &&
          fxHandle.feedback &&
          fxHandle.wet
        ) {
          const dt = Math.max(0.03, Math.min(1.6, fx.data.delayTime ?? 0.36));
          const fb = Math.max(0, Math.min(0.76, fx.data.feedback ?? 0.38));
          fxHandle.delay.delayTime.setTargetAtTime(dt, now, 0.02);
          fxHandle.delayR?.delayTime.setTargetAtTime(Math.min(1.8, dt * 1.02), now, 0.02);
          fxHandle.feedback.gain.setTargetAtTime(fb, now, 0.015);
          fxHandle.feedbackR?.gain.setTargetAtTime(fb, now, 0.015);
          fxHandle.wet.gain.setTargetAtTime(mix, now, 0.015);
        } else if (fxHandle.type === "reverb" && fxHandle.wet) {
          fxHandle.wet.gain.setTargetAtTime(mix * 0.92, now, 0.015);
        }
      }
    }
  }

  private rebuildMixerGraph(): void {
    if (!this.ctx || !this.song) return;
    for (const handle of this.channelHandles.values()) {
      try {
        handle.input.disconnect();
        handle.sidechain.disconnect();
        handle.chGain.disconnect();
        handle.chPan.disconnect();
        handle.analyser?.disconnect();
      } catch {
        // ignore
      }
    }
    this.channelHandles.clear();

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
    this.channelHandles.set("main", mainBuilt);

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
      this.channelHandles.set(ch.id, built);
    }

    this.lastTopologySig = computeMixerTopologySignature(song);
  }

  syncSong(song: GsSong): void {
    this.song = song;
    if (!this.ctx) return;
    const nextSig = computeMixerTopologySignature(song);
    if (nextSig !== this.lastTopologySig || this.channelHandles.size === 0) {
      this.rebuildMixerGraph();
    } else {
      this.updateMixerParamsInPlace(song);
    }
  }

  setMode(mode: DawPlaybackMode, activePatternId: string): void {
    const modeChanged = this.mode !== mode;
    const patternChanged = mode === "pattern" && this.activePatternId !== activePatternId;
    this.mode = mode;
    this.activePatternId = activePatternId;

    if (this.playing && (modeChanged || patternChanged) && this.song) {
      this.fadeOutActiveVoices();
      this.currentBeat =
        mode === "pattern"
          ? 0
          : clampBeatForMode(this.song, mode, activePatternId, this.currentBeat);
      if (this.ctx) {
        this.nextScheduleTime = this.ctx.currentTime + 0.025;
      }
      this.emitBeat(this.currentBeat);
    }
  }

  setBeat(beat: number): void {
    this.currentBeat = this.song
      ? clampBeatForMode(this.song, this.mode, this.activePatternId, beat)
      : Math.max(0, beat);
    if (this.playing && this.ctx) {
      this.fadeOutActiveVoices();
      this.nextScheduleTime = this.ctx.currentTime + 0.025;
    }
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

  subscribePlaying(cb: (playing: boolean) => void): () => void {
    this.onPlayingListeners.add(cb);
    return () => this.onPlayingListeners.delete(cb);
  }

  private emitBeat(beat: number): void {
    for (const cb of this.onBeatListeners) cb(beat);
  }

  private emitPlaying(playing: boolean): void {
    for (const cb of this.onPlayingListeners) cb(playing);
  }

  getChannelAnalyser(channelId: string): AnalyserNode | null {
    return this.channelHandles.get(channelId)?.analyser ?? null;
  }

  getChannelPeak(channelId: string): number {
    const an = this.channelHandles.get(channelId)?.analyser ?? null;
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
    const nextSig = computeMixerTopologySignature(song);
    if (!this.song || this.channelHandles.size === 0 || nextSig !== this.lastTopologySig) {
      this.song = song;
      this.rebuildMixerGraph();
    } else {
      this.song = song;
    }
    const target =
      this.channelHandles.get(opts.dest)?.input ??
      this.channelHandles.get("main")?.input ??
      ctx.destination;
    const fakeKey: GsKey = {
      id: "audition",
      key: opts.midi,
      when: 0,
      duration: 0.65,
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
      if (syn) triggerSynthVoice(ctx, target, syn, fakeKey, now, 0.5);
    }
  }

  start(song: GsSong, mode: DawPlaybackMode, activePatternId: string, startBeat?: number): void {
    claimAudioFocus("daw");
    const ctx = this.ensureContext();
    this.fadeOutActiveVoices();

    this.song = song;
    this.mode = mode;
    this.activePatternId = activePatternId;

    const nextSig = computeMixerTopologySignature(song);
    if (this.channelHandles.size === 0 || nextSig !== this.lastTopologySig) {
      this.rebuildMixerGraph();
    } else {
      this.updateMixerParamsInPlace(song);
    }

    if (startBeat !== undefined) {
      this.currentBeat = clampBeatForMode(song, mode, activePatternId, startBeat);
    } else if (mode === "pattern") {
      this.currentBeat = 0;
    } else {
      this.currentBeat = clampBeatForMode(song, mode, activePatternId, this.currentBeat);
    }

    this.playing = true;
    this.nextScheduleTime = ctx.currentTime + 0.025;
    this.emitPlaying(true);
    this.emitBeat(this.currentBeat);

    if (this.schedulerTimer !== null) window.clearInterval(this.schedulerTimer);
    this.schedulerTimer = window.setInterval(() => this.tickScheduler(), 25);
  }

  stop(): void {
    const wasPlaying = this.playing;
    this.playing = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.fadeOutActiveVoices();
    this.currentBeat = this.mode === "pattern" ? 0 : (this.song?.loopA ?? 0);
    if (wasPlaying) this.emitPlaying(false);
    this.emitBeat(this.currentBeat);
  }

  private tickScheduler(): void {
    if (!this.playing || !this.ctx || !this.song) return;
    const song = this.song;
    const lookaheadSec = 0.11;
    const stepBeats = 0.125;
    const secPerBeat = 60 / Math.max(60, song.bpm);

    const patDuration = song.patterns[this.activePatternId]?.duration ?? 4;
    const loopStart = this.mode === "pattern" ? 0 : (song.loopA ?? 0);
    const loopEnd =
      this.mode === "pattern"
        ? Math.max(1, patDuration)
        : Math.max(4, song.loopB ?? song.duration);

    if (this.currentBeat < loopStart || this.currentBeat >= loopEnd) {
      this.currentBeat = loopStart;
    }

    while (this.nextScheduleTime < this.ctx.currentTime + lookaheadSec) {
      const fromBeat = this.currentBeat;
      const toBeat = fromBeat + stepBeats;

      const hits = collectNotesInWindow(song, this.mode, this.activePatternId, fromBeat, toBeat);
      for (const hit of hits) {
        const destNode =
          this.channelHandles.get(hit.pattern.dest)?.input ??
          this.channelHandles.get("main")?.input ??
          this.ctx.destination;
        const whenSec = this.nextScheduleTime + hit.beatOffset * secPerBeat;
        const durSec = Math.max(0.04, hit.key.duration * secPerBeat);

        if (hit.pattern.type === "drums") {
          triggerDrumVoice(this.ctx, destNode, hit.key, whenSec, this.activeVoices);
          // Trigger musical kick sidechain pump on melodic & bass buses when kick is audible
          if (hit.key.key <= 37 && isChannelAudible(song, hit.pattern.dest)) {
            for (const handle of this.channelHandles.values()) {
              scheduleSidechainDuck(handle.sidechain, handle.id, whenSec, secPerBeat, hit.key.gain);
            }
          }
        } else {
          const syn = song.synths[hit.pattern.synthId];
          if (syn) triggerSynthVoice(this.ctx, destNode, syn, hit.key, whenSec, durSec, this.activeVoices);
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
    const totalSec = spanBeats * secPerBeat + 2.0;

    const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * totalSec), sampleRate);
    const irCache = new Map<number, AudioBuffer>();
    const handles = new Map<string, ChannelLiveHandle>();
    const effects = Object.values(song.effects);

    const mainCh = song.channels.main!;
    const mainBuilt = buildChannelGraph(offline, mainCh, effects, song, offline.destination, irCache);
    handles.set("main", mainBuilt);

    for (const ch of Object.values(song.channels)) {
      if (ch.id === "main") continue;
      const built = buildChannelGraph(offline, ch, effects, song, mainBuilt.input, irCache);
      handles.set(ch.id, built);
    }

    const hits = collectNotesInWindow(song, "song", "", startBeat, startBeat + spanBeats);
    const scheduled: ScheduledNote[] = hits.map((h) => ({
      pattern: h.pattern,
      key: h.key,
      timeSec: 0.02 + h.beatOffset * secPerBeat,
      durationSec: Math.max(0.04, h.key.duration * secPerBeat),
    }));

    for (const ev of scheduled) {
      const target = handles.get(ev.pattern.dest)?.input ?? mainBuilt.input;
      if (ev.pattern.type === "drums") {
        triggerDrumVoice(offline, target, ev.key, ev.timeSec);
        if (ev.key.key <= 37 && isChannelAudible(song, ev.pattern.dest)) {
          for (const handle of handles.values()) {
            scheduleSidechainDuck(handle.sidechain, handle.id, ev.timeSec, secPerBeat, ev.key.gain);
          }
        }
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
