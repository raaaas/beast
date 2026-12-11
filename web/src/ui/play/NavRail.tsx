import { Icon, type IconName } from "../play/icons";

export type ScreenTab = "daw" | "pads" | "play" | "code" | "library" | "mixer" | "ai" | "set";

interface NavItem {
  label: string;
  icon: IconName;
  tab?: ScreenTab;
  tag?: string;
}

const ITEMS: NavItem[] = [
  { label: "DAW", icon: "daw", tab: "daw" },
  { label: "PADS", icon: "grid", tab: "pads" },
  { label: "PLAY", icon: "play", tab: "play" },
  { label: "CODE", icon: "code", tab: "code" },
  { label: "LIBRARY", icon: "library", tab: "library" },
  { label: "MIXER", icon: "mixer", tab: "mixer" },
  { label: "AI", icon: "sparkle", tab: "ai" },
  { label: "SET", icon: "settings", tab: "set" },
];

export function NavRail({ active, onChange }: { active: ScreenTab; onChange: (tab: ScreenTab) => void }) {
  return (
    <nav
      aria-label="Primary console navigation"
      class="flex w-[88px] shrink-0 flex-col overflow-y-auto border-r border-outline bg-surface"
    >
      {ITEMS.map((item) => {
        const enabled = item.tab !== undefined;
        const selected = item.tab === active;
        return (
          <button
            key={item.label}
            type="button"
            disabled={!enabled}
            aria-current={selected ? "page" : undefined}
            aria-disabled={!enabled}
            title={enabled ? item.label : `${item.label} arrives in ${item.tag}`}
            class={`relative flex h-[76px] w-[88px] shrink-0 flex-col items-center justify-center gap-1 ${
              selected ? "bg-surface-raised text-primary" : "text-on-surface-dim"
            } ${enabled ? "hover:text-on-surface" : "cursor-not-allowed opacity-45"}`}
            onClick={() => item.tab && onChange(item.tab)}
          >
            {selected ? <span class="absolute inset-y-0 left-0 w-1 bg-primary" /> : null}
            {item.tag ? (
              <span class="absolute right-1 top-1 rounded-sm border border-outline px-1 font-label text-[12px] text-on-surface-dim">
                {item.tag}
              </span>
            ) : null}
            <Icon name={item.icon} size={24} />
            <span class="font-label text-label font-semibold uppercase tracking-wider">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
