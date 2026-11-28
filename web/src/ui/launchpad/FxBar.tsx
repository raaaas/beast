// Performance FX strip: hold-to-engage touchpads + PANIC.
// FILTER drags horizontally (1 = open), the others drag up for more wet/drive.
// A quick tap LATCHES the current value so it survives release; tap again to
// unlatch and spring back. STUTTER is pure hold (no latch).
import { useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import type { LPMasterFx } from "../../launchpad/types";

type FxKey = "filter" | "reverb" | "delay" | "drive";

interface FxPadSpec {
  key: FxKey | "stutter";
  label: string;
  axis: "h" | "v";
  /** value it springs back to when not latched */
  rest: number;
  color: string;
}

const PADS: FxPadSpec[] = [
  { key: "filter", label: "FILTER", axis: "h", rest: 1, color: "#22e4ff" },
  { key: "stutter", label: "STUTTER", axis: "v", rest: 0, color: "#ff2e9a" },
  { key: "reverb", label: "REVERB", axis: "v", rest: 0, color: "#9b6bff" },
  { key: "delay", label: "DELAY", axis: "v", rest: 0, color: "#b6ff3b" },
  { key: "drive", label: "DRIVE", axis: "v", rest: 0, color: "#ffb020" },
];

interface DragState {
  key: FxKey | "stutter";
  startX: number;
  startY: number;
  startValue: number;
  moved: boolean;
  downAt: number;
}

const TAP_MS = 300;
const TAP_SLOP_PX = 8;

export function FxBar({
  fx,
  onFx,
  onPanic,
}: {
  fx: LPMasterFx;
  onFx: (patch: Partial<LPMasterFx>) => void;
  onPanic: () => void;
}) {
  const dragRef = useRef<DragState | null>(null);
  const [latched, setLatched] = useState<Record<FxKey, boolean>>({
    filter: false,
    reverb: false,
    delay: false,
    drive: false,
  });

  const valueOf = (key: FxKey | "stutter") => (key === "stutter" ? (fx.stutter ? 1 : 0) : fx[key]);

  type FxPointerEvent = JSX.TargetedPointerEvent<HTMLDivElement>;

  function handleDown(event: FxPointerEvent, key: FxKey | "stutter") {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      key,
      startX: event.clientX,
      startY: event.clientY,
      startValue: valueOf(key),
      moved: false,
      downAt: performance.now(),
    };
    if (key === "stutter") onFx({ stutter: true });
  }

  function handleMove(event: FxPointerEvent, key: FxKey) {
    const drag = dragRef.current;
    if (!drag || drag.key !== key) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > TAP_SLOP_PX || Math.abs(dy) > TAP_SLOP_PX) drag.moved = true;
    const span = key === "filter" ? box.width : box.height;
    const delta = key === "filter" ? dx / span : -dy / span;
    const next = Math.min(1, Math.max(0, drag.startValue + delta));
    onFx({ [key]: next } as Partial<LPMasterFx>);
  }

  function handleUp(key: FxKey | "stutter") {
    const drag = dragRef.current;
    dragRef.current = null;
    if (key === "stutter") {
      onFx({ stutter: false });
      return;
    }
    if (!drag || drag.key !== key) return;
    const isTap = !drag.moved && performance.now() - drag.downAt < TAP_MS;
    if (isTap) {
      const nowLatched = !latched[key];
      setLatched((prev) => ({ ...prev, [key]: nowLatched }));
      if (!nowLatched) onFx({ [key]: PADS.find((p) => p.key === key)?.rest ?? 0 });
      return;
    }
    if (!latched[key]) {
      const rest = PADS.find((p) => p.key === key)?.rest ?? 0;
      onFx({ [key]: rest } as Partial<LPMasterFx>); // spring back on release
    }
  }

  return (
    <div class="lp-fxbar" aria-label="Performance FX">
      {PADS.map((spec) => {
        const key = spec.key;
        const isStutter = key === "stutter";
        const value = isStutter ? (fx.stutter ? 1 : 0) : valueOf(key);
        const latchedOn = isStutter ? false : latched[key];
        const fill =
          spec.axis === "h" ? `width:${Math.round(value * 100)}%` : `height:${Math.round(value * 100)}%`;
        return (
          <div
            key={spec.key}
            role="button"
            tabindex={0}
            class="lp-fx"
            data-axis={spec.axis}
            data-latched={latchedOn ? "true" : undefined}
            data-pressed={isStutter && fx.stutter ? "true" : undefined}
            style={`--fx-color:${spec.color}`}
            aria-label={`${spec.label} touchpad`}
            onPointerDown={(event) => handleDown(event, key)}
            onPointerMove={(event) => {
              if (key !== "stutter") handleMove(event, key);
            }}
            onPointerUp={() => handleUp(key)}
            onPointerCancel={() => {
              const drag = dragRef.current;
              if (drag && drag.key === key) dragRef.current = null;
              if (key === "stutter") {
                onFx({ stutter: false });
                return;
              }
              if (!latched[key]) onFx({ [key]: spec.rest } as Partial<LPMasterFx>);
            }}
          >
            <span class="lp-fx-fill" style={fill} />
            <span class="lp-fx-label">{spec.label}</span>
            {latchedOn ? <span class="lp-fx-latch">LATCH</span> : null}
          </div>
        );
      })}
      <button type="button" class="lp-panic" onPointerDown={onPanic}>
        PANIC
      </button>
    </div>
  );
}
