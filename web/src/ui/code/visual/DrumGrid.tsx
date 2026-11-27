import type { DrumsModel } from "../../../state/types";
import { setLaneProbability, setLaneSample, toggleHit } from "../../../engine/visual/edit";

const SAMPLES = ["sbd", "white", "pink", "brown"] as const;

export function DrumGrid({
  model,
  color,
  onChange,
}: {
  model: DrumsModel;
  color: string;
  onChange: (next: DrumsModel) => void;
}) {
  const columns = `134px repeat(${model.steps}, minmax(0, 1fr))`;
  return (
    <div class="flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-auto rounded-sm border border-outline bg-background p-2">
      {model.lanes.map((lane, laneIndex) => {
        const prob = lane.prob?.[0] ?? 1;
        return (
          <div key={laneIndex} class="grid min-h-[36px] items-stretch gap-1" style={`grid-template-columns:${columns}`}>
            <div class="flex items-center gap-1 rounded-sm border border-outline bg-surface-raised px-1.5">
              <select
                aria-label={`Lane ${laneIndex + 1} sample`}
                value={lane.sample}
                class="min-w-0 flex-1 bg-transparent font-label text-[12px] uppercase text-on-surface outline-none"
                onChange={(event) => onChange(setLaneSample(model, laneIndex, event.currentTarget.value))}
              >
                {SAMPLES.map((sample) => (
                  <option key={sample} value={sample}>
                    {sample}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Lane ${laneIndex + 1} probability ${Math.round(prob * 100)} percent`}
                class="shrink-0 rounded-sm border border-outline px-1 font-code text-[12px] text-on-surface-dim"
                onClick={() => onChange(setLaneProbability(model, laneIndex, prob > 0.9 ? 0.75 : prob > 0.6 ? 0.5 : 1))}
              >
                P{Math.round(prob * 100)}
              </button>
            </div>
            {Array.from({ length: model.steps }, (_, step) => {
              const hit = lane.hits[step] ?? 0;
              return (
                <button
                  key={step}
                  type="button"
                  aria-label={`Lane ${laneIndex + 1} step ${step + 1}`}
                  data-hit={hit}
                  class={`min-w-0 rounded-sm border ${
                    hit === 0
                      ? "border-outline/40 bg-surface-raised/60"
                      : hit === 2
                        ? "border-on-surface"
                        : "border-transparent"
                  }`}
                  style={hit > 0 ? `background:${color};opacity:${hit === 2 ? 1 : 0.7}` : undefined}
                  onClick={() => onChange(toggleHit(model, laneIndex, step))}
                >
                  {hit === 2 ? <span class="mx-auto block h-1 w-1 rounded-full bg-background" /> : null}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
