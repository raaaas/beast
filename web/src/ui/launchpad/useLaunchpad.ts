// Launchpad UI state hook. Talks ONLY to the public engine contract:
// engine.ts (getLaunchpadEngine), library.ts (getSample), store.ts (layout persistence).
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { LPBeat, LPLayout, LPMasterFx, LPPad, LPSampleDef } from "../../launchpad/types";
import { getLaunchpadEngine } from "../../launchpad/engine";
import { getSample } from "../../launchpad/library";
import { defaultLayout, loadLayout, saveLayout } from "../../launchpad/store";

export type PadVisualState = "idle" | "queued" | "playing";

const LONG_PRESS_MS = 500;
const ONESHOT_ACTIVE_GRACE_MS = 600;

const DEFAULT_FX: LPMasterFx = {
  filter: 1,
  reverb: 0,
  delay: 0,
  drive: 0,
  stutter: false,
  pan: 0,
  gate: false,
};
const DEFAULT_VOLUME = 0.9; // engine's masterGain default

/** Settings copied by COPY PAD (everything that makes a pad sound/look the way it does). */
function padToPatch(pad: LPPad): Partial<LPPad> {
  return {
    label: pad.label,
    sampleId: pad.sampleId,
    mode: pad.mode,
    quantize: pad.quantize,
    gain: pad.gain,
    pitch: pad.pitch,
    reverse: pad.reverse,
    cutoff: pad.cutoff,
    reverb: pad.reverb,
    delay: pad.delay,
    pan: pad.pan,
    filterType: pad.filterType,
    decay: pad.decay,
    color: pad.color,
  };
}

interface PressEntry {
  index: number;
  timer: number;
  longFired: boolean;
}

function loadLayoutSafe(): LPLayout {
  try {
    return normalizeLayout(loadLayout());
  } catch {
    return defaultLayout();
  }
}

/** Fill in fields the persistence layer may not know about yet (pan/filterType/decay, master pan/gate). */
function normalizeLayout(layout: LPLayout): LPLayout {
  let changed = false;
  const pads = layout.pads.map((pad) => {
    const patch: Partial<LPPad> = {};
    if (pad.pan === undefined) (patch as { pan: number }).pan = 0;
    if (pad.filterType === undefined) (patch as { filterType: "lp" | "hp" }).filterType = "lp";
    if (pad.decay === undefined) (patch as { decay: number }).decay = 0;
    if (Object.keys(patch).length === 0) return pad;
    changed = true;
    return { ...pad, ...patch };
  });
  const masterFx: LPMasterFx = {
    ...layout.masterFx,
    pan: layout.masterFx.pan ?? 0,
    gate: layout.masterFx.gate ?? false,
  };
  if (!changed && masterFx === layout.masterFx) return layout;
  return { ...layout, pads: changed ? pads : layout.pads, masterFx };
}

export function useLaunchpad() {
  const [layout, setLayout] = useState<LPLayout>(loadLayoutSafe);
  const [ready, setReady] = useState(false);
  const [beat, setBeat] = useState<LPBeat | null>(null);
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const [queued, setQueued] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [masterFx, setMasterFxState] = useState<LPMasterFx>(DEFAULT_FX);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [clipboard, setClipboard] = useState<Partial<LPPad> | null>(null);
  // MASTER volume — wired to the engine's setMasterVolume (0..1.5).
  const [masterVolume, setMasterVolumeState] = useState(DEFAULT_VOLUME);

  const layoutRef = useRef(layout);
  const playingRef = useRef<Record<string, boolean>>({});
  const queuedRef = useRef<Record<string, boolean>>({});
  const progressRef = useRef<Record<string, number>>({});
  const readyRef = useRef(false);
  const initPromiseRef = useRef<Promise<boolean> | null>(null);
  const firedAtRef = useRef<Record<string, number>>({});
  const pressesRef = useRef(new Map<number, PressEntry>());

  const applyPlaying = useCallback((padId: string, on: boolean) => {
    const next = { ...playingRef.current };
    if (on) next[padId] = true;
    else delete next[padId];
    playingRef.current = next;
    setPlaying(next);
  }, []);

  const applyQueued = useCallback((padId: string, on: boolean) => {
    const next = { ...queuedRef.current };
    if (on) next[padId] = true;
    else delete next[padId];
    queuedRef.current = next;
    setQueued(next);
  }, []);

  /** Re-read the engine's actual playing set — events missed while this view was
   *  unmounted (e.g. the user visited another tab) would otherwise leave sounding
   *  pads looking idle. Called on mount and whenever readiness flips. */
  const resyncPlaying = useCallback(() => {
    const engine = getLaunchpadEngine();
    if (!engine.isReady()) return;
    const next: Record<string, boolean> = {};
    for (const pad of layoutRef.current.pads) {
      if (!pad.sampleId) continue;
      try {
        if (engine.isPadPlaying(pad.id)) next[pad.id] = true;
      } catch {
        /* engine quirk — the subscription still corrects it */
      }
    }
    playingRef.current = next;
    setPlaying(next);
  }, []);

  const sampleFor = useCallback((id: string | null): LPSampleDef | undefined => {
    if (!id) return undefined;
    try {
      return getSample(id) as LPSampleDef | undefined;
    } catch {
      return undefined;
    }
  }, []);

  const resumeEngine = useCallback(() => {
    const engine = getLaunchpadEngine();
    try {
      void engine.resume();
    } catch {
      /* engine not created yet — enableAudio() will init it */
    }
  }, []);

  // ---- audio gate --------------------------------------------------------
  const enableAudio = useCallback((): Promise<boolean> => {
    resumeEngine(); // cheap, works even when already initialised
    if (readyRef.current) return Promise.resolve(true);
    if (initPromiseRef.current) return initPromiseRef.current;
    const promise = (async () => {
      const engine = getLaunchpadEngine();
      try {
        // Set layout BPM BEFORE init() so loop buffers synthesize at the exact layout tempo.
        engine.setBpm(layoutRef.current.bpm);
        if (!engine.isReady()) await engine.init();
        engine.setBpm(layoutRef.current.bpm);
        try {
          setMasterFxState({ ...engine.getMasterFx() });
          setMasterVolumeState(Math.min(1.5, Math.max(0, engine.getMasterVolume())));
        } catch {
          setMasterFxState(DEFAULT_FX);
        }
        await engine.resume();
        readyRef.current = engine.isReady();
        setReady(readyRef.current);
        return readyRef.current;
      } catch {
        /* stay gated; user can tap again */
        return false;
      } finally {
        initPromiseRef.current = null;
      }
    })();
    initPromiseRef.current = promise;
    return promise;
  }, [resumeEngine]);

  useEffect(() => {
    const engine = getLaunchpadEngine();
    if (engine.isReady()) {
      readyRef.current = true;
      setReady(true);
    }
    resyncPlaying(); // pads already sounding when this view mounts light up immediately
    const offState = engine.onPadState((padId, isPlaying) => {
      applyPlaying(padId, isPlaying);
      if (isPlaying) applyQueued(padId, false);
    });
    const offBeat = engine.onBeat((next) => setBeat(next));
    return () => {
      offState();
      offBeat();
    };
  }, [applyPlaying, applyQueued, resyncPlaying]);

  // audio gate just opened → the engine may have been initialized since mount
  useEffect(() => {
    if (ready) resyncPlaying();
  }, [ready, resyncPlaying]);

  // ---- progress polling (rAF while anything is playing) ------------------
  useEffect(() => {
    const ids = Object.keys(playing);
    if (ids.length === 0) return;
    const engine = getLaunchpadEngine();
    let raf = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      const next: Record<string, number> = {};
      let changed = false;
      for (const id of ids) {
        let value = 0;
        try {
          value = engine.padProgress(id);
        } catch {
          value = 0;
        }
        if (Math.abs(value - (progressRef.current[id] ?? 0)) > 0.002) changed = true;
        next[id] = value;
      }
      progressRef.current = next;
      if (changed) setProgress(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [playing]);

  // ---- pad actions -------------------------------------------------------
  const executeTap = useCallback(
    (index: number) => {
      const pad = layoutRef.current.pads[index];
      if (!pad) return;
      const sample = sampleFor(pad.sampleId);
      if (!sample) return;
      const engine = getLaunchpadEngine();
      if (!engine.isReady()) return;
      firedAtRef.current[pad.id] = Date.now();
      if (pad.mode === "loop") {
        if (playingRef.current[pad.id] || queuedRef.current[pad.id]) {
          engine.stopPad(pad.id);
          if (queuedRef.current[pad.id]) applyQueued(pad.id, false);
        } else {
          if (pad.quantize !== "off") applyQueued(pad.id, true);
          engine.launchPad(pad, sample);
        }
      } else {
        engine.triggerPad(pad, sample); // oneshot / hold fire immediately
        applyPlaying(pad.id, true);
      }
    },
    [applyPlaying, applyQueued, sampleFor],
  );

  const tapPad = useCallback(
    (index: number) => {
      if (readyRef.current && getLaunchpadEngine().isReady()) {
        executeTap(index);
        return;
      }
      void enableAudio().then((ok) => {
        if (ok) executeTap(index);
      });
    },
    [enableAudio, executeTap],
  );

  const releasePad = useCallback(
    (index: number) => {
      const pad = layoutRef.current.pads[index];
      if (!pad) return;
      if (pad.mode !== "hold") return;
      getLaunchpadEngine().releasePad(pad.id);
      applyPlaying(pad.id, false);
    },
    [applyPlaying],
  );

  const padDown = useCallback(
    (index: number, pointerId: number) => {
      const pad = layoutRef.current.pads[index];
      if (!pad) return;
      enableAudio(); // first interaction unlocks the AudioContext
      const entry: PressEntry = { index, timer: 0, longFired: false };
      entry.timer = window.setTimeout(() => {
        entry.longFired = true;
        pressesRef.current.delete(pointerId);
        setEditingIndex(index); // long-press wins: pending tap is suppressed
      }, LONG_PRESS_MS);
      pressesRef.current.set(pointerId, entry);
      if (pad.sampleId && pad.mode !== "loop") tapPad(index); // oneshot/hold play on finger-down
    },
    [enableAudio, tapPad],
  );

  const padUp = useCallback(
    (index: number, pointerId: number) => {
      const entry = pressesRef.current.get(pointerId);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      pressesRef.current.delete(pointerId);
      const pad = layoutRef.current.pads[index];
      if (!pad) return;
      if (entry.longFired) return; // became an edit; hold pads keep sounding as a live audition
      if (pad.mode === "loop") tapPad(index);
      else if (pad.mode === "hold") releasePad(index);
    },
    [releasePad, tapPad],
  );

  const padCancel = useCallback(
    (index: number, pointerId: number) => {
      const entry = pressesRef.current.get(pointerId);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      pressesRef.current.delete(pointerId);
      if (!entry.longFired) releasePad(index);
    },
    [releasePad],
  );

  // ---- scenes ------------------------------------------------------------
  const executeScene = useCallback(
    (row: number) => {
      const pads = layoutRef.current.pads;
      const engine = getLaunchpadEngine();
      if (!engine.isReady()) return;
      for (let col = 0; col < 8; col++) {
        const pad = pads[row * 8 + col];
        if (!pad || !pad.sampleId) continue;
        const sample = sampleFor(pad.sampleId);
        if (!sample) continue;
        firedAtRef.current[pad.id] = Date.now();
        if (pad.mode === "loop") {
          if (playingRef.current[pad.id] || queuedRef.current[pad.id]) continue;
          if (pad.quantize !== "off") applyQueued(pad.id, true);
          engine.launchPad(pad, sample);
        } else {
          engine.triggerPad(pad, sample); // oneshot/hold on the row fire instantly
          applyPlaying(pad.id, true);
        }
      }
    },
    [applyPlaying, applyQueued, sampleFor],
  );

  const launchScene = useCallback(
    (row: number) => {
      if (readyRef.current && getLaunchpadEngine().isReady()) {
        executeScene(row);
        return;
      }
      void enableAudio().then((ok) => {
        if (ok) executeScene(row);
      });
    },
    [enableAudio, executeScene],
  );

  const releaseScene = useCallback(
    (row: number) => {
      const pads = layoutRef.current.pads;
      const engine = getLaunchpadEngine();
      for (let col = 0; col < 8; col++) {
        const pad = pads[row * 8 + col];
        if (pad && pad.mode === "hold") {
          engine.releasePad(pad.id);
          applyPlaying(pad.id, false);
        }
      }
    },
    [applyPlaying],
  );

  /** Active when every sampled pad on the row is sounding (oneshots get a short grace window). */
  const sceneActive = useCallback((row: number) => {
    const pads = layoutRef.current.pads;
    let sampled = 0;
    for (let col = 0; col < 8; col++) {
      const pad = pads[row * 8 + col];
      if (!pad || !pad.sampleId) continue;
      sampled++;
      if (playingRef.current[pad.id]) continue;
      if (pad.mode !== "loop" && Date.now() - (firedAtRef.current[pad.id] ?? 0) < ONESHOT_ACTIVE_GRACE_MS) continue;
      return false;
    }
    return sampled > 0;
  }, []);

  // ---- layout editing ----------------------------------------------------
  const updatePad = useCallback(
    (index: number, patch: Partial<LPPad>) => {
      const prev = layoutRef.current;
      const current = prev.pads[index];
      if (!current) return;
      const nextPad: LPPad = { ...current, ...patch };
      const pads = prev.pads.slice();
      pads[index] = nextPad;
      const next: LPLayout = { ...prev, pads };
      layoutRef.current = next;
      setLayout(next);
      saveLayout(next);

      const audibleKeys: Array<keyof LPPad> = [
        "sampleId",
        "mode",
        "quantize",
        "gain",
        "pitch",
        "reverse",
        "cutoff",
        "filterType",
        "decay",
        "reverb",
        "delay",
        "pan",
      ];
      if (!audibleKeys.some((key) => key in patch)) return;
      if (!playingRef.current[current.id] && !queuedRef.current[current.id]) return;
      const engine = getLaunchpadEngine();
      const sample = sampleFor(nextPad.sampleId);
      if (!sample) {
        engine.stopPad(nextPad.id);
        return;
      }
      if (nextPad.mode === "loop") {
        engine.stopPad(nextPad.id); // restart so new settings are audible immediately
        engine.launchPad(nextPad, sample);
      } else {
        // hold/oneshot voices can't take live param edits: stop, and re-hit only
        // when the sound or the mode itself changed
        engine.stopPad(nextPad.id);
        if ("sampleId" in patch || "mode" in patch) engine.triggerPad(nextPad, sample);
      }
    },
    [sampleFor],
  );

  const copyPad = useCallback((index: number) => {
    const pad = layoutRef.current.pads[index];
    if (pad) setClipboard(padToPatch(pad));
  }, []);

  const pastePad = useCallback(
    (index: number) => {
      if (clipboard) updatePad(index, clipboard);
    },
    [clipboard, updatePad],
  );

  const clearPad = useCallback(
    (index: number) => {
      updatePad(index, { label: "", sampleId: null });
    },
    [updatePad],
  );

  const closeEditor = useCallback(() => setEditingIndex(null), []);

  // ---- transport / fx ----------------------------------------------------
  const setBpm = useCallback((bpm: number) => {
    const clamped = Math.min(200, Math.max(60, Math.round(bpm)));
    try {
      getLaunchpadEngine().setBpm(clamped);
    } catch {
      /* engine not ready; layout still records the choice */
    }
    const prev = layoutRef.current;
    if (prev.bpm === clamped) return;
    const next: LPLayout = { ...prev, bpm: clamped };
    layoutRef.current = next;
    setLayout(next);
    saveLayout(next);
  }, []);

  const nudgeBpm = useCallback(
    (delta: number) => setBpm((layoutRef.current?.bpm ?? 120) + delta),
    [setBpm],
  );

  const setFx = useCallback((patch: Partial<LPMasterFx>) => {
    const engine = getLaunchpadEngine();
    try {
      engine.setMasterFx(patch);
      setMasterFxState({ ...engine.getMasterFx() });
    } catch {
      setMasterFxState((prev) => ({ ...prev, ...patch }));
    }
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    const clamped = Math.min(1.5, Math.max(0, volume));
    try {
      getLaunchpadEngine().setMasterVolume(clamped);
    } catch {
      /* engine not ready; slider still shows the choice */
    }
    setMasterVolumeState(clamped);
  }, []);

  const panic = useCallback(() => {
    const engine = getLaunchpadEngine();
    try {
      engine.stopAll();
      engine.setMasterFx({ stutter: false, gate: false });
    } catch {
      /* engine not ready */
    }
    playingRef.current = {};
    setPlaying({});
    queuedRef.current = {};
    setQueued({});
    progressRef.current = {};
    setProgress({});
    setMasterFxState(DEFAULT_FX);
  }, []);

  // ---- MY SOUNDS (user-imported samples) ---------------------------------
  const [userSamples, setUserSamples] = useState<LPSampleDef[]>([]);

  const refreshUserSamples = useCallback(() => {
    try {
      setUserSamples(getLaunchpadEngine().userSamples());
    } catch {
      setUserSamples([]); // engine not ready / API not landed yet
    }
  }, []);

  // refresh whenever the pad editor opens
  useEffect(() => {
    if (editingIndex !== null) refreshUserSamples();
  }, [editingIndex, refreshUserSamples]);

  /** Decode audio files off the main engine ctx and register them as MY SOUNDS. Never throws. */
  const importUserSamples = useCallback(
    async (files: File[]): Promise<{ imported: number; failed: number }> => {
      const usable = files.filter((file) => file.size > 0);
      if (usable.length === 0) return { imported: 0, failed: files.length };
      let imported = 0;
      let failed = 0;
      const ctx = new AudioContext(); // temporary decode ctx; AudioBuffers are context-independent
      try {
        const engine = getLaunchpadEngine();
        for (const file of usable) {
          try {
            const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
            engine.registerUserSample(file.name.replace(/\.[^.]+$/, ""), buffer);
            imported++;
          } catch {
            failed++; // undecodable file — skip it, keep importing the rest
          }
        }
      } catch {
        failed += usable.length - imported; // engine not ready / API missing
      } finally {
        void ctx.close();
      }
      refreshUserSamples();
      return { imported, failed };
    },
    [refreshUserSamples],
  );

  const removeUserSample = useCallback(
    (id: string) => {
      try {
        getLaunchpadEngine().deleteUserSample(id);
      } catch {
        /* engine not ready */
      }
      refreshUserSamples();
    },
    [refreshUserSamples],
  );

  return {
    layout,
    ready,
    beat,
    playing,
    queued,
    progress,
    masterFx,
    editingIndex,
    clipboard,
    masterVolume,
    enableAudio,
    padDown,
    padUp,
    padCancel,
    tapPad,
    releasePad,
    launchScene,
    releaseScene,
    sceneActive,
    updatePad,
    copyPad,
    pastePad,
    clearPad,
    closeEditor,
    setBpm,
    nudgeBpm,
    setFx,
    setMasterVolume,
    panic,
    userSamples,
    importUserSamples,
    removeUserSample,
  };
}

export type LaunchpadApi = ReturnType<typeof useLaunchpad>;
