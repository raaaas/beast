// The Library screen is EMPTY by owner decision (2026-11-28): every pattern
// collection card added by the agent was removed. Content returns only when
// the owner puts something here.

export function LibraryScreen() {
  return (
    <main class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4">
      <div class="shrink-0">
        <h1 class="font-display text-display font-bold tracking-tight text-on-surface">LIBRARY</h1>
        <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">
          OFFLINE
        </p>
      </div>
      <div class="flex flex-1 items-center justify-center">
        <p class="font-label text-[12px] uppercase tracking-wider text-on-surface-dim">EMPTY</p>
      </div>
    </main>
  );
}
