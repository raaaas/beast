export type IconName =
  | "play"
  | "pause"
  | "stop"
  | "grid"
  | "code"
  | "library"
  | "mixer"
  | "sparkle"
  | "settings"
  | "lock"
  | "plus"
  | "repeat"
  | "volume"
  | "bolt"
  | "daw";

const PATHS: Record<IconName, string> = {
  play: "M8 5v14l11-7z",
  pause: "M9 5v14M15 5v14",
  stop: "M6 6h12v12H6z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  code: "M8 6 3 12l5 6M16 6l5 6-5 6",
  library: "M4 5v14M8 5v14M12 5l4 15M17 5l4 15",
  mixer: "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4",
  sparkle: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  plus: "M12 5v14M5 12h14",
  repeat: "M4 9V7h13l-3-3M20 15v2H7l3 3",
  volume: "M4 10v4h4l5 4V6l-5 4zM17 9a4 4 0 0 1 0 6",
  bolt: "M13 2 4 14h6l-1 8 9-12h-6z",
  daw: "M3 5h8v4H3zM9 10h12v4H9zM3 15h11v4H3z",
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const filled = name === "play" || name === "sparkle" || name === "bolt";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
