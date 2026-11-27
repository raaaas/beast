import type { MonoModel } from "../../../state/types";
import { keyAllowed, keyboardKeys } from "../../../engine/visual/scale";

export function Keyboard({
  model,
  scaleLock,
  color,
  onKey,
}: {
  model: MonoModel;
  scaleLock: boolean;
  color: string;
  onKey: (degree: number | null, midi: number) => void;
}) {
  const keys = keyboardKeys(model);
  return (
    <div class="flex h-[76px] shrink-0 items-stretch gap-1 rounded-sm border border-outline bg-surface-raised p-1.5">
      {keys.map((key) => {
        const inScale = key.degree !== null;
        return (
          <button
            key={key.midi}
            type="button"
            aria-label={`Key ${key.label}${inScale ? "" : " out of scale"}`}
            title={key.label}
            aria-disabled={!inScale && scaleLock}
            class={`relative flex min-w-0 flex-1 items-end justify-center rounded-sm border pb-0.5 font-code text-[10px] ${
              inScale ? "border-outline bg-surface text-on-surface" : "border-outline/40 bg-surface/40 text-on-surface-dim"
            } ${!inScale && scaleLock ? "cursor-not-allowed opacity-35" : "active:scale-[0.97]"}`}
            style={inScale ? `border-color:${color}` : undefined}
            onPointerDown={(event) => {
              event.preventDefault();
              if (!keyAllowed(key.degree, scaleLock)) return;
              onKey(key.degree, key.midi);
            }}
          >
            {inScale ? (
              <>
                <span class="absolute inset-x-1 top-1 h-1 rounded-full" style={`background:${color}`} />
                <span class="pb-0.5">{key.label.replace(/-?\d+$/, "")}</span>
              </>
            ) : (
              <span class="mb-1 h-1 w-1 rounded-full bg-outline" />
            )}
          </button>
        );
      })}
    </div>
  );
}
