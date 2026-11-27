import { Icon, type IconName } from "./icons";

const ITEMS: { label: string; icon: IconName; active: boolean }[] = [
  { label: "PLAY", icon: "grid", active: true },
  { label: "CODE", icon: "code", active: false },
  { label: "LIBRARY", icon: "library", active: false },
  { label: "MIXER", icon: "mixer", active: false },
  { label: "AI", icon: "sparkle", active: false },
  { label: "SET", icon: "settings", active: false },
];

export function NavRail() {
  return (
    <nav
      aria-label="Primary console navigation"
      class="flex w-[88px] shrink-0 flex-col border-r border-outline bg-surface"
    >
      {ITEMS.map((item) => (
        <button
          key={item.label}
          type="button"
          disabled={!item.active}
          aria-current={item.active ? "page" : undefined}
          title={item.active ? item.label : `${item.label} arrives in M2+`}
          class={`relative flex h-[88px] w-[88px] flex-col items-center justify-center gap-1.5 ${
            item.active
              ? "bg-surface-raised text-primary"
              : "text-on-surface-dim opacity-60"
          }`}
        >
          {item.active ? <span class="absolute inset-y-0 left-0 w-1 bg-primary" /> : null}
          <Icon name={item.icon} size={28} />
          <span class="font-label text-label font-semibold uppercase tracking-wider">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
