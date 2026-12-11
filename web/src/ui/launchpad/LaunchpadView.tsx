// Launchpad screen — 8x8 RGB pad grid + scene rail + FX bar + transport.
// Self-contained: talks to the launchpad engine through useLaunchpad only.
import { useRef } from "preact/hooks";
import { FxBar } from "./FxBar";
import { PadCell } from "./PadCell";
import { PadEditor } from "./PadEditor";
import { useLaunchpad, type PadVisualState } from "./useLaunchpad";
import "./launchpad.css";

const SCENE_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function LaunchpadView() {
  const lp = useLaunchpad();
  const layout = lp.layout;
  const viewRef = useRef<HTMLElement | null>(null);

  const toggleFullscreen = () => {
    const el = viewRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        const wide = el as FullscreenElement;
        if (el.requestFullscreen) void el.requestFullscreen();
        else void wide.webkitRequestFullscreen?.(); // iPad Safari
      }
    } catch {
      /* fullscreen denied (iframe/permission) — pad grid still works */
    }
  };

  const editingPad = lp.editingIndex !== null ? layout.pads[lp.editingIndex] : undefined;

  const padState = (index: number): PadVisualState => {
    const pad = layout.pads[index];
    if (!pad) return "idle";
    if (lp.playing[pad.id]) return "playing";
    if (lp.queued[pad.id]) return "queued";
    return "idle";
  };

  return (
    <main ref={viewRef} class="lp-view" onPointerDown={() => lp.enableAudio()} aria-label="Launchpad performance grid">
      {/* ---- transport strip ---- */}
      <header class="lp-transport">
        <div class="lp-bpm">
          <button type="button" class="lp-tbtn" aria-label="Decrease tempo" onClick={() => lp.nudgeBpm(-1)}>
            −
          </button>
          <span class="lp-bpm-value" aria-live="polite">
            {Math.round(layout.bpm)}
            <small>BPM</small>
          </span>
          <button type="button" class="lp-tbtn" aria-label="Increase tempo" onClick={() => lp.nudgeBpm(1)}>
            +
          </button>
        </div>
        <div class="lp-beats" aria-label="Beat indicator">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} class="lp-beat-dot" data-on={lp.beat?.beat === i ? "true" : undefined} />
          ))}
        </div>
        <label class="lp-master">
          <span>MASTER</span>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={lp.masterVolume}
            onInput={(event) => lp.setMasterVolume(Number(event.currentTarget.value))}
            aria-label="Master volume"
          />
        </label>
        <button
          type="button"
          class="lp-tbtn"
          aria-label="Toggle fullscreen"
          title="Fullscreen"
          onClick={toggleFullscreen}
        >
          ⛶
        </button>
      </header>

      {/* ---- grid + scene rail ---- */}
      <div class="lp-body">
        <div class="lp-grid" aria-label="8 by 8 pad grid">
          {layout.pads.map((pad) => (
            <PadCell
              key={pad.id}
              pad={pad}
              state={padState(pad.index)}
              progress={lp.progress[pad.id] ?? 0}
              onDown={lp.padDown}
              onUp={lp.padUp}
              onCancel={lp.padCancel}
            />
          ))}
        </div>
        <div class="lp-scenes" aria-label="Scene launchers">
          {SCENE_ROWS.map((row) => (
            <button
              key={row}
              type="button"
              class="lp-scene"
              data-active={lp.sceneActive(row) ? "true" : undefined}
              aria-label={`Launch scene ${row + 1}`}
              onPointerDown={() => lp.launchScene(row)}
              onPointerUp={() => lp.releaseScene(row)}
              onPointerCancel={() => lp.releaseScene(row)}
            >
              {row + 1}
            </button>
          ))}
        </div>
      </div>

      {/* ---- fx strip ---- */}
      <FxBar
        fx={lp.masterFx}
        onFx={lp.setFx}
        onPanic={lp.panic}
        bpm={layout.bpm}
        onBpm={lp.setBpm}
      />

      {/* ---- pad editor ---- */}
      {editingPad ? (
        <PadEditor
          pad={editingPad}
          clipboard={lp.clipboard}
          userSamples={lp.userSamples}
          onImport={lp.importUserSamples}
          onDeleteUserSample={lp.removeUserSample}
          onUpdate={(patch) => lp.updatePad(editingPad.index, patch)}
          onCopy={() => lp.copyPad(editingPad.index)}
          onPaste={() => lp.pastePad(editingPad.index)}
          onClear={() => lp.clearPad(editingPad.index)}
          onClose={lp.closeEditor}
        />
      ) : null}

      {/* ---- audio gate ---- */}
      {!lp.ready ? (
        <div class="lp-gate">
          <button
            type="button"
            class="lp-gate-btn"
            onPointerDown={() => void lp.enableAudio()}
            onClick={() => void lp.enableAudio()}
          >
            TAP TO ENABLE AUDIO
          </button>
        </div>
      ) : null}
    </main>
  );
}
