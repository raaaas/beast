import { describe, expect, it } from "vitest";
import { transportReducer } from "../src/ui/play/transport";

describe("transport reducer", () => {
  it("transitions running -> paused -> running", () => {
    expect(transportReducer("running", { type: "pause" })).toBe("paused");
    expect(transportReducer("paused", { type: "resume" })).toBe("running");
  });

  it("stopping wins from running or paused", () => {
    expect(transportReducer("running", { type: "stop" })).toBe("stopped");
    expect(transportReducer("paused", { type: "stop" })).toBe("stopped");
  });

  it("does not pause or resume from stopped", () => {
    expect(transportReducer("stopped", { type: "pause" })).toBe("stopped");
    expect(transportReducer("stopped", { type: "resume" })).toBe("stopped");
  });

  it("a pad tap restarts from stopped or paused", () => {
    expect(transportReducer("stopped", { type: "pad-tap" })).toBe("running");
    expect(transportReducer("paused", { type: "pad-tap" })).toBe("running");
  });

  it("panic always un-stops the transport", () => {
    expect(transportReducer("stopped", { type: "panic" })).toBe("running");
    expect(transportReducer("paused", { type: "panic" })).toBe("running");
  });
});
