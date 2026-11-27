/**
 * Transport phase is intentionally separate from engine errors and pad
 * selection. STOP clears pads; PAUSE never does. A pad tap is always a start
 * gesture and auto-resumes a paused/stopped transport.
 */
export type TransportPhase = "running" | "paused" | "stopped";

export type TransportAction =
  | { type: "stop" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "pad-tap" }
  | { type: "panic" };

export function transportReducer(current: TransportPhase, action: TransportAction): TransportPhase {
  switch (action.type) {
    case "stop":
      return "stopped";
    case "pause":
      return current === "running" ? "paused" : current;
    case "resume":
      return current === "paused" ? "running" : current;
    case "pad-tap":
      return "running";
    case "panic":
      return "running";
  }
}
