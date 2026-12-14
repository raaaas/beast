import { claimAudioFocus, registerAudioEngine } from "../audio/coordinator";

export interface StudioDeckState {
  playing: boolean;
  currentTime: number;
  duration: number;
  loop: boolean;
  volume: number;
  playbackRate: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  filterHz: number;
}

type StateListener = (state: StudioDeckState) => void;

class RealMusicStudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private lowEq: BiquadFilterNode | null = null;
  private midEq: BiquadFilterNode | null = null;
  private highEq: BiquadFilterNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private currentObjectUrl: string | null = null;
  private listeners = new Set<StateListener>();
  private state: StudioDeckState = {
    playing: false,
    currentTime: 0,
    duration: 0,
    loop: true,
    volume: 0.9,
    playbackRate: 1,
    lowDb: 0,
    midDb: 0,
    highDb: 0,
    filterHz: 20000,
  };

  constructor() {
    registerAudioEngine("lyria", () => this.stop());
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (!this.audio) {
      const el = new Audio();
      el.crossOrigin = "anonymous";
      el.loop = this.state.loop;
      el.preload = "auto";
      el.playbackRate = this.state.playbackRate;

      el.addEventListener("timeupdate", () => {
        this.state = {
          ...this.state,
          currentTime: el.currentTime || 0,
          duration: Number.isFinite(el.duration) ? el.duration : this.state.duration,
        };
        this.emit();
      });
      el.addEventListener("loadedmetadata", () => {
        this.state = {
          ...this.state,
          duration: Number.isFinite(el.duration) ? el.duration : 0,
        };
        this.emit();
      });
      el.addEventListener("play", () => {
        this.state = { ...this.state, playing: true };
        this.emit();
      });
      el.addEventListener("pause", () => {
        this.state = { ...this.state, playing: false };
        this.emit();
      });
      el.addEventListener("ended", () => {
        this.state = { ...this.state, playing: false, currentTime: 0 };
        this.emit();
      });
      this.audio = el;
    }
    return this.audio;
  }

  private ensureGraph(): void {
    const el = this.ensureAudioElement();
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;

      const sourceNode = ctx.createMediaElementSource(el);

      const lowEq = ctx.createBiquadFilter();
      lowEq.type = "lowshelf";
      lowEq.frequency.value = 120;
      lowEq.gain.value = this.state.lowDb;

      const midEq = ctx.createBiquadFilter();
      midEq.type = "peaking";
      midEq.frequency.value = 1100;
      midEq.Q.value = 1.0;
      midEq.gain.value = this.state.midDb;

      const highEq = ctx.createBiquadFilter();
      highEq.type = "highshelf";
      highEq.frequency.value = 6500;
      highEq.gain.value = this.state.highDb;

      const masterFilter = ctx.createBiquadFilter();
      masterFilter.type = "lowpass";
      masterFilter.frequency.value = this.state.filterHz;
      masterFilter.Q.value = 1.2;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.state.volume;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;

      sourceNode.connect(lowEq);
      lowEq.connect(midEq);
      midEq.connect(highEq);
      highEq.connect(masterFilter);
      masterFilter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.sourceNode = sourceNode;
      this.lowEq = lowEq;
      this.midEq = midEq;
      this.highEq = highEq;
      this.masterFilter = masterFilter;
      this.masterGain = masterGain;
      this.analyser = analyser;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  getState(): StudioDeckState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const cb of this.listeners) cb(this.state);
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  loadBlob(blob: Blob, autoPlay = false): void {
    const el = this.ensureAudioElement();
    el.pause();
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    const url = URL.createObjectURL(blob);
    this.currentObjectUrl = url;
    el.src = url;
    el.currentTime = 0;
    this.state = { ...this.state, playing: false, currentTime: 0, duration: 0 };
    this.emit();
    if (autoPlay) {
      void this.play();
    }
  }

  loadUrl(url: string, autoPlay = false): void {
    const el = this.ensureAudioElement();
    el.pause();
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    el.src = url;
    el.currentTime = 0;
    this.state = { ...this.state, playing: false, currentTime: 0, duration: 0 };
    this.emit();
    if (autoPlay) {
      void this.play();
    }
  }

  async play(): Promise<void> {
    const el = this.ensureAudioElement();
    if (!el.src) return;
    claimAudioFocus("lyria");
    this.ensureGraph();
    await el.play();
  }

  pause(): void {
    this.audio?.pause();
  }

  stop(): void {
    if (!this.audio) return;
    this.audio.pause();
    try {
      this.audio.currentTime = 0;
    } catch {
      // ignore if not loaded
    }
    this.state = { ...this.state, playing: false, currentTime: 0 };
    this.emit();
  }

  seek(timeSec: number): void {
    if (!this.audio || !Number.isFinite(timeSec)) return;
    const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : this.state.duration;
    const clamped = Math.max(0, Math.min(dur || 0, timeSec));
    this.audio.currentTime = clamped;
    this.state = { ...this.state, currentTime: clamped };
    this.emit();
  }

  setLoop(loop: boolean): void {
    const el = this.ensureAudioElement();
    el.loop = loop;
    this.state = { ...this.state, loop };
    this.emit();
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1.2, volume));
    this.state = { ...this.state, volume: clamped };
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
    }
    this.emit();
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.75, Math.min(1.35, rate));
    const el = this.ensureAudioElement();
    el.playbackRate = clamped;
    this.state = { ...this.state, playbackRate: clamped };
    this.emit();
  }

  setEq(band: "low" | "mid" | "high", db: number): void {
    const clamped = Math.max(-12, Math.min(12, db));
    const now = this.ctx?.currentTime ?? 0;
    if (band === "low") {
      this.state = { ...this.state, lowDb: clamped };
      this.lowEq?.gain.setTargetAtTime(clamped, now, 0.015);
    } else if (band === "mid") {
      this.state = { ...this.state, midDb: clamped };
      this.midEq?.gain.setTargetAtTime(clamped, now, 0.015);
    } else {
      this.state = { ...this.state, highDb: clamped };
      this.highEq?.gain.setTargetAtTime(clamped, now, 0.015);
    }
    this.emit();
  }

  setFilterHz(hz: number): void {
    const clamped = Math.max(180, Math.min(20000, hz));
    this.state = { ...this.state, filterHz: clamped };
    if (this.masterFilter && this.ctx) {
      this.masterFilter.frequency.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    this.emit();
  }

  resetMastering(): void {
    this.setEq("low", 0);
    this.setEq("mid", 0);
    this.setEq("high", 0);
    this.setFilterHz(20000);
    this.setPlaybackRate(1);
  }
}

export const realMusicPlayer = new RealMusicStudioPlayer();
