// M0 scaffold placeholder. The real screens (PLAY, CODE, ...) arrive in M1+.
// This page exists to prove the design tokens are wired end-to-end.
import type { Group } from "../state/types";

const GROUPS: readonly Group[] = ["drums", "bass", "synth", "sample", "fx", "ai"];

export function App() {
  return (
    <main class="min-h-screen bg-background p-4 text-body text-on-surface">
      <h1 class="font-display text-display font-bold tracking-tight">BEAST</h1>
      <p class="mt-1 text-on-surface-dim">
        M0 scaffold — design tokens below. Play screen arrives in M1.
      </p>
      <section class="mt-6 max-w-xl rounded-md border border-outline bg-surface p-4">
        <h2 class="font-label text-label font-semibold uppercase tracking-wider text-on-surface-dim">
          Group colors
        </h2>
        <ul class="mt-3 grid grid-cols-6 gap-2">
          {GROUPS.map((g) => (
            <li key={g} class="text-center">
              <div
                class="glow-group mx-auto h-10 w-10 rounded-sm"
                style={`color: var(--color-group-${g}); background: var(--color-group-${g})`}
              />
              <span class="mt-1 block font-label text-[12px] text-on-surface-dim">{g}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
