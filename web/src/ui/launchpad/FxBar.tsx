// Performance FX strip — the full 8-pad FX performer + PANIC.
// LOWPASS drags horizontally (1 = open), REVERB/DELAY/DRIVE drag up for wet,
// PAN drags horizontally around centre (-1 L … +1 R). Drags spring back on
// release unless a quick tap LATCHES them; tap again to unlatch.
// STUTTER and GATE are pure hold pads. DOUBLE is a tap-toggle that doubles /
// halves the tempo (engine BPM clamped 60..200).
import { useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import type { LPMasterFx } from "../../launchpad/types";

type DragKey = "filter" | "reverb" | "delay" | "drive" | "pan";
type HoldKey = "stutter" | "gate";
type FxKey = DragKey | HoldKey | "double";

interface FxPadSpec {
  key: FxKey;
  label: string;
  axis: "h" | "v";
  kind: "drag" | "hold" | "tap";
  /** fill grows from the middle (PAN) instead of the edge */
  center?: boolean;
  /** value it springs back to when not latched */
  rest: number;
  color: string;
}

const PADS: FxPadSpec[] = [
  { key: "filter", label: "LOWPASS", axis: "h", kind: "drag", rest: 1, color: "#22e4ff" },
  { key: "stutter", label: "STUTTER", axis: "v", kind: "hold", rest: 0, color: "#ff2e9a" },
  { key: "gate", label: "GATE", axis: "v", kind: "hold", rest: 0, color: "#ff3b4e" },
  { key: "reverb", label: "REVERB", axis: "v", kind: "drag", rest: 0, color: "#9b6bff" },
  { key: "delay", label: "DELAY", axis: "v", kind: "drag", rest: 0, color: "#b6ff3b" },
  { key: "drive", label: "DRIVE", axis: "v", kind: "drag", rest: 0, color: "#ffb020" },
  { key: "pan", label: "PAN", axis: "h", kind: "drag", center: true, rest: 0, color: "#4d7cff" },
  { key: "double", label: "DOUBLE", axis: "v", kind: "tap", rest: 0, color: "#f2f3f8" },
];

interface DragState {
  key: FxKey;
  startX: number;
  startY: number;
  startValue: number;
  moved: boolean;
  downAt: number;
}

const TAP_MS = 300;
const TAP_SLOP_PX = 8;
const BPM_MIN = 60;
const BPM_MAX = 200;

const clampBpm = (bpm: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(bpm)));

export function FxBar({
  fx,
  onFx,
  onPanic,
  bpm,
  onBpm,
}: {
  fx: LPMasterFx;
  onFx: (patch: Partial<LPMasterFx>) => void;
  onPanic: () => void;
  /** current tempo — DOUBLE tap-toggles ×2 / ÷2 around it */
  bpm: number;
  onBpm: (bpm: number) => void;
}) {
  // one drag per active pointer → two pads can be played at once
  const dragsRef = useRef(new Map<number, DragState>());
  const [latched, setLatched] = useState<Record<DragKey, boolean>>({
    filter: false,
    reverb: false,
    delay: false,
    drive: false,
    pan: false,
  });
  const [doubled, setDoubled] = useState(false);

  const valueOf = (key: FxKey): number => {
    if (key === "stutter") return fx.stutter ? 1 : 0;
    if (key === "gate") return fx.gate ? 1 : 0;
    if (key === "double") return doubled ? 1 : 0;
    return fx[key];
  };

  type FxPointerEvent = JSX.TargetedPointerEvent<HTMLDivElement>;

  function engageHold(key: HoldKey, on: boolean) {
    onFx(key === "stutter" ? { stutter: on } : { gate: on });
  }

  function toggleDouble() {
    const next = !doubled;
    onBpm(clampBpm(next ? bpm * 2 : bpm / 2));
    setDoubled(next);
  }

  function handleDown(event: FxPointerEvent, spec: FxPadSpec) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const key = spec.key;
    if (spec.kind === "hold") {
      dragsRef.current.set(event.pointerId, {
        key,
        startX: event.clientX,
        startY: event.clientY,
        startValue: 1,
        moved: false,
        downAt: performance.now(),
      });
      engageHold(key as HoldKey, true);
      return;
    }
    if (spec.kind === "tap") {
      dragsRef.current.set(event.pointerId, {
        key,
        startX: event.clientX,
        startY: event.clientY,
        startValue: 1,
        moved: false,
        downAt: performance.now(),
      });
      return;
    }
    dragsRef.current.set(event.pointerId, {
      key,
      startX: event.clientX,
      startY: event.clientY,
      startValue: valueOf(key),
      moved: false,
      downAt: performance.now(),
    });
  }

  function handleMove(event: FxPointerEvent, spec: FxPadSpec) {
    if (spec.kind !== "drag") return;
    const drag = dragsRef.current.get(event.pointerId);
    if (!drag || drag.key !== spec.key) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > TAP_SLOP_PX || Math.abs(dy) > TAP_SLOP_PX) drag.moved = true;
    if (spec.axis === "h") {
      const span = box.width;
      const next =
        spec.key === "pan"
          ? Math.min(1, Math.max(-1, drag.startValue + (dx / span) * 2))
          : Math.min(1, Math.max(0, drag.startValue + dx / span));
      onFx({ [spec.key]: next } as Partial<LPMasterFx>);
    } else {
      const next = Math.min(1, Math.max(0, drag.startValue + -dy / box.height));
      onFx({ [spec.key]: next } as Partial<LPMasterFx>);
    }
  }

  function handleUp(event: FxPointerEvent, spec: FxPadSpec) {
    const drag = dragsRef.current.get(event.pointerId);
    dragsRef.current.delete(event.pointerId);
    if (!drag || drag.key !== spec.key) return;
    const key = spec.key as HoldKey;
    if (spec.kind === "hold") {
      engageHold(key, false);
      return;
    }
    if (spec.kind === "tap") {
      if (!drag.moved) toggleDouble();
      return;
    }
    const dragKey = key as DragKey;
    const isTap = !drag.moved && performance.now() - drag.downAt < TAP_MS;
    if (isTap) {
      const nowLatched = !latched[dragKey];
      setLatched((prev) => ({ ...prev, [dragKey]: nowLatched }));
      if (!nowLatched) onFx({ [dragKey]: spec.rest } as Partial<LPMasterFx>);
      return;
    }
    if (!latched[dragKey]) onFx({ [dragKey]: spec.rest } as Partial<LPMasterFx>); // spring back
  }

  return (
    <div class="lp-fxbar" aria-label="Performance FX">
      {PADS.map((spec) => {
        const value = valueOf(spec.key);
        const active =
          (spec.key === "stutter" && fx.stutter) ||
          (spec.key === "gate" && fx.gate) ||
          (spec.key === "double" && doubled);
        const latchedOn = spec.kind === "drag" && latched[spec.key as DragKey];
        let fill: string;
        if (spec.center) {
          const pct = value * 50;
          fill = `left:${50 + Math.min(0, pct)}%;width:${Math.abs(pct)}%`;
        } else {
          fill =
            spec.axis === "h"
              ? `width:${Math.round(value * 100)}%`
              : `height:${Math.round(value * 100)}%`;
        }
        return (
          <div
            key={spec.key}
            role="button"
            tabindex={0}
            class="lp-fx"
            data-axis={spec.axis}
            data-kind={spec.kind}
            data-latched={latchedOn ? "true" : undefined}
            data-pressed={active ? "true" : undefined}
            style={`--fx-color:${spec.color}`}
            aria-label={`${spec.label} touchpad`}
            aria-pressed={active ? "true" : latchedOn ? "true" : "false"}
            onPointerDown={(event) => handleDown(event, spec)}
            onPointerMove={(event) => handleMove(event, spec)}
            onPointerUp={(event) => handleUp(event, spec)}
            onPointerCancel={(event) => {
              const drag = dragsRef.current.get(event.pointerId);
              dragsRef.current.delete(event.pointerId);
              if (!drag || drag.key !== spec.key) return;
              if (spec.kind === "hold") engageHold(spec.key as HoldKey, false);
              else if (spec.kind === "drag" && !latched[spec.key as DragKey])
                onFx({ [spec.key]: spec.rest } as Partial<LPMasterFx>);
            }}
          >
            <span class="lp-fx-fill" style={fill} />
            <span class="lp-fx-label">{spec.label}</span>
            {latchedOn ? <span class="lp-fx-latch">LATCH</span> : null}
            {spec.key === "double" && doubled ? <span class="lp-fx-latch">×2</span> : null}
          </div>
        );
      })}
      <button type="button" class="lp-panic" onPointerDown={onPanic}>
        PANIC
      </button>
    </div>
  );
}
