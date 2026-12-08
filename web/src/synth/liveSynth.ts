export type SynthEngineId = "acid303" | "psyFm" | "supersaw" | "kickRumble";
export type ArpMode = "off" | "up" | "down" | "psy16";

export interface SynthPatch {
  engine: SynthEngineId;
  name: string;
  waveform: OscillatorType;
  cutoff: number; // 80..9000 Hz
  resonance: number; // 0.5..20
  envMod: number; // 0..1 filter envelope depth
  attack: number; // 0.002..0.5 s
  decay: number; // 0.05..1.5 s
  sustain: number; // 0..1
  release: number; // 0.03..1.8 s
  fmRatio: number; // 0.5..8 (psyFm)
  fmIndex: number; // 0..1200 Hz (psyFm)
  detune: number; // 0..45 cents (supersaw)
  kickSweep: number; // 120..900 Hz (kickRumble)
  drive: number; // 0..1
  delayMix: number; // 0..0.75
  reverbMix: number; // 0..0.8
  gain: number; // 0.2..1.0
}

export const SYNTH_PRESETS: Record<SynthEngineId, SynthPatch> = {
  acid303: {
    engine: "acid303",
    name: "Berlin Acid 303",
    waveform: "sawtooth",
    cutoff: 520,
    resonance: 14,
    envMod: 0.85,
    attack: 0.004,
    decay: 0.24,
    sustain: 0.28,
    release: 0.12,
    fmRatio: 2,
    fmIndex: 0,
    detune: 4,
    kickSweep: 320,
    drive: 0.62,
    delayMix: 0.24,
    reverbMix: 0.14,
    gain: 0.72,
  },
  psyFm: {
    engine: "psyFm",
    name: "Goa FM Squelch",
    waveform: "sawtooth",
    cutoff: 1350,
    resonance: 11,
    envMod: 0.72,
    attack: 0.005,
    decay: 0.19,
    sustain: 0.22,
    release: 0.18,
    fmRatio: 3.5,
    fmIndex: 680,
    detune: 8,
    kickSweep: 400,
    drive: 0.45,
    delayMix: 0.36,
    reverbMix: 0.26,
    gain: 0.68,
  },
  supersaw: {
    engine: "supersaw",
    name: "Warehouse Dub Stab",
    waveform: "sawtooth",
    cutoff: 1950,
    resonance: 4.5,
    envMod: 0.55,
    attack: 0.012,
    decay: 0.38,
    sustain: 0.45,
    release: 0.48,
    fmRatio: 1,
    fmIndex: 0,
    detune: 24,
    kickSweep: 220,
    drive: 0.25,
    delayMix: 0.42,
    reverbMix: 0.45,
    gain: 0.65,
  },
  kickRumble: {
    engine: "kickRumble",
    name: "Forest Rumble Kick",
    waveform: "sine",
    cutoff: 2400,
    resonance: 2.2,
    envMod: 0.6,
    attack: 0.002,
    decay: 0.34,
    sustain: 0.05,
    release: 0.16,
    fmRatio: 1.5,
    fmIndex: 120,
    detune: 0,
    kickSweep: 520,
    drive: 0.52,
    delayMix: 0.05,
    reverbMix: 0.32,
    gain: 0.85,
  },
};

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const NOTE_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

export function midiToNoteName(midi: number): string {
  const n = NOTE_NAMES[((midi % 12) + 12) % 12] ?? "c";
  const oct = Math.floor(midi / 12) - 1;
  return `${n}${oct}`;
}

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(n);
  const k = 1 + amount * 36;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function buildImpulseResponse(ctx: BaseAudioContext, seconds = 1.9, decay = 2.8): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return buf;
}

interface ActiveVoice {
  stop: (at?: number) => void;
}

class LiveClubSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private voices = new Map<number, ActiveVoice>();
  private patch: SynthPatch = { ...SYNTH_PRESETS.acid303 };

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;

      const masterFilter = ctx.createBiquadFilter();
      masterFilter.type = "lowpass";
      masterFilter.frequency.value = 18000;
      masterFilter.Q.value = 1;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;

      const delayNode = ctx.createDelay(1.2);
      delayNode.delayTime.value = 0.32;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.38;
      const delayWet = ctx.createGain();
      delayWet.gain.value = this.patch.delayMix;

      const reverbConvolver = ctx.createConvolver();
      reverbConvolver.buffer = buildImpulseResponse(ctx, 1.8, 3.0);
      const reverbWet = ctx.createGain();
      reverbWet.gain.value = this.patch.reverbMix;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;

      masterFilter.connect(masterGain);
      masterFilter.connect(delayNode);
      delayNode.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayNode.connect(delayWet);
      delayWet.connect(masterGain);

      masterFilter.connect(reverbConvolver);
      reverbConvolver.connect(reverbWet);
      reverbWet.connect(masterGain);

      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.masterFilter = masterFilter;
      this.masterGain = masterGain;
      this.delayNode = delayNode;
      this.delayFeedback = delayFeedback;
      this.delayWet = delayWet;
      this.reverbConvolver = reverbConvolver;
      this.reverbWet = reverbWet;
      this.analyser = analyser;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  getPatch(): SynthPatch {
    return this.patch;
  }

  setPatch(next: SynthPatch) {
    this.patch = { ...next };
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.delayWet?.gain.setTargetAtTime(next.delayMix, now, 0.02);
      this.reverbWet?.gain.setTargetAtTime(next.reverbMix, now, 0.02);
    }
  }

  setMasterMacro(cutoffHz: number, resonance: number, delayMix?: number, reverbMix?: number) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    this.masterFilter?.frequency.setTargetAtTime(Math.max(90, Math.min(18000, cutoffHz)), now, 0.015);
    this.masterFilter?.Q.setTargetAtTime(Math.max(0.7, Math.min(18, resonance)), now, 0.015);
    if (delayMix !== undefined && this.delayWet) {
      this.delayWet.gain.setTargetAtTime(Math.max(0, Math.min(0.85, delayMix)), now, 0.02);
    }
    if (reverbMix !== undefined && this.reverbWet) {
      this.reverbWet.gain.setTargetAtTime(Math.max(0, Math.min(0.85, reverbMix)), now, 0.02);
    }
  }

  noteOn(midi: number, velocity = 0.85, durationSec?: number) {
    const ctx = this.ensureContext();
    if (!this.masterFilter) return;

    // Retrigger cleanly if same note held
    this.noteOff(midi);

    const p = this.patch;
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(p.gain * velocity, now + Math.max(0.002, p.attack));
    amp.gain.exponentialRampToValueAtTime(
      Math.max(0.001, p.gain * velocity * Math.max(0.05, p.sustain)),
      now + Math.max(0.002, p.attack) + Math.max(0.03, p.decay),
    );

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.setValueAtTime(p.resonance, now);
    const baseCut = Math.max(80, p.cutoff);
    const peakCut = Math.min(16000, baseCut + p.envMod * 6400);
    filter.frequency.setValueAtTime(peakCut, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(80, baseCut),
      now + Math.max(0.03, p.decay * 0.9),
    );

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(p.drive);
    shaper.oversample = "2x";

    filter.connect(shaper);
    shaper.connect(amp);
    amp.connect(this.masterFilter);

    const stopList: OscillatorNode[] = [];

    if (p.engine === "supersaw") {
      const detunes = [-p.detune, -p.detune * 0.45, 0, p.detune * 0.45, p.detune];
      const mixGain = ctx.createGain();
      mixGain.gain.value = 1 / Math.sqrt(detunes.length);
      mixGain.connect(filter);
      for (const dt of detunes) {
        const osc = ctx.createOscillator();
        osc.type = p.waveform === "sine" ? "sawtooth" : p.waveform;
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(dt, now);
        osc.connect(mixGain);
        osc.start(now);
        stopList.push(osc);
      }
    } else if (p.engine === "psyFm") {
      const carrier = ctx.createOscillator();
      carrier.type = p.waveform;
      carrier.frequency.setValueAtTime(freq, now);

      const mod = ctx.createOscillator();
      mod.type = "sine";
      mod.frequency.setValueAtTime(freq * p.fmRatio, now);

      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(p.fmIndex, now);
      modGain.gain.exponentialRampToValueAtTime(Math.max(10, p.fmIndex * 0.2), now + p.decay);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filter);
      mod.start(now);
      carrier.start(now);
      stopList.push(mod, carrier);
    } else if (p.engine === "kickRumble") {
      const sub = ctx.createOscillator();
      sub.type = "sine";
      const targetHz = Math.max(36, Math.min(110, freq * 0.5));
      sub.frequency.setValueAtTime(targetHz + p.kickSweep, now);
      sub.frequency.exponentialRampToValueAtTime(targetHz, now + 0.075);

      const click = ctx.createOscillator();
      click.type = "triangle";
      click.frequency.setValueAtTime(1600, now);
      click.frequency.exponentialRampToValueAtTime(120, now + 0.018);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.45, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

      sub.connect(filter);
      click.connect(clickGain);
      clickGain.connect(filter);
      sub.start(now);
      click.start(now);
      stopList.push(sub, click);
    } else {
      // Classic Acid 303 single-osc + sub harmonic presence
      const osc = ctx.createOscillator();
      osc.type = p.waveform;
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      stopList.push(osc);
    }

    const voice: ActiveVoice = {
      stop: (at?: number) => {
        const t = at ?? ctx.currentTime;
        const rel = Math.max(0.025, p.release);
        try {
          amp.gain.cancelScheduledValues(t);
          amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), t);
          amp.gain.exponentialRampToValueAtTime(0.0001, t + rel);
          for (const osc of stopList) {
            osc.stop(t + rel + 0.02);
          }
        } catch {
          // ignore already stopped
        }
      },
    };

    this.voices.set(midi, voice);

    if (durationSec !== undefined) {
      const stopAt = now + durationSec;
      voice.stop(stopAt);
      window.setTimeout(() => {
        if (this.voices.get(midi) === voice) {
          this.voices.delete(midi);
        }
      }, Math.ceil((durationSec + p.release + 0.05) * 1000));
    }
  }

  noteOff(midi: number) {
    const voice = this.voices.get(midi);
    if (!voice) return;
    voice.stop();
    this.voices.delete(midi);
  }

  allNotesOff() {
    for (const [, voice] of this.voices) {
      voice.stop();
    }
    this.voices.clear();
  }

  /** Bounce the current synth patch to a 1-second AudioBuffer for saving into Launchpad My Sounds */
  async renderOneShot(midi = 41): Promise<AudioBuffer> {
    const sampleRate = 44100;
    const duration = 0.85;
    const offline = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
    const p = this.patch;
    const freq = midiToFreq(midi);

    const amp = offline.createGain();
    amp.gain.setValueAtTime(0.0001, 0);
    amp.gain.linearRampToValueAtTime(p.gain, Math.max(0.002, p.attack));
    amp.gain.exponentialRampToValueAtTime(0.0008, duration - 0.03);

    const filter = offline.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = p.resonance;
    filter.frequency.setValueAtTime(Math.min(14000, p.cutoff + p.envMod * 5600), 0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, p.cutoff), Math.max(0.05, p.decay));

    const shaper = offline.createWaveShaper();
    shaper.curve = makeDriveCurve(p.drive);

    filter.connect(shaper);
    shaper.connect(amp);
    amp.connect(offline.destination);

    if (p.engine === "kickRumble") {
      const osc = offline.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(50 + p.kickSweep, 0);
      osc.frequency.exponentialRampToValueAtTime(46, 0.08);
      osc.connect(filter);
      osc.start(0);
      osc.stop(duration);
    } else if (p.engine === "psyFm") {
      const carrier = offline.createOscillator();
      carrier.type = p.waveform;
      carrier.frequency.setValueAtTime(freq, 0);
      const mod = offline.createOscillator();
      mod.frequency.setValueAtTime(freq * p.fmRatio, 0);
      const modGain = offline.createGain();
      modGain.gain.setValueAtTime(p.fmIndex, 0);
      modGain.gain.exponentialRampToValueAtTime(20, p.decay);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filter);
      mod.start(0);
      carrier.start(0);
      mod.stop(duration);
      carrier.stop(duration);
    } else {
      const detunes = p.engine === "supersaw" ? [-p.detune, 0, p.detune] : [0];
      for (const dt of detunes) {
        const osc = offline.createOscillator();
        osc.type = p.waveform;
        osc.frequency.setValueAtTime(freq, 0);
        osc.detune.setValueAtTime(dt, 0);
        osc.connect(filter);
        osc.start(0);
        osc.stop(duration);
      }
    }

    return offline.startRendering();
  }
}

export const liveSynth = new LiveClubSynth();

export function getLiveSynthAnalyser(): AnalyserNode | null {
  return liveSynth.getAnalyser();
}

export function patchToWalzerTrackExpr(patch: SynthPatch, notes = "f2 ~ f2 g#2 f2 c3 ~ d#2"): string {
  const wave = patch.waveform === "sine" ? "sine" : patch.waveform === "square" ? "square" : "sawtooth";
  const lpf = Math.round(patch.cutoff);
  const lpq = Number(Math.min(18, patch.resonance).toFixed(1));
  const dist = Number(Math.min(0.8, patch.drive).toFixed(2));
  const del = Number(patch.delayMix.toFixed(2));
  const room = Number(patch.reverbMix.toFixed(2));
  const gain = Number(patch.gain.toFixed(2));

  if (patch.engine === "kickRumble") {
    return `s("bd*4").lpf(${Math.max(400, lpf)}).distort(${dist}).room(${room}).gain(${gain}).during("1-16")`;
  }
  return `note("${notes}").s("${wave}").lpf(${lpf}).lpq(${lpq}).distort(${dist}).delay(${del}).room(${room}).gain(${gain}).during("1-16")`;
}
