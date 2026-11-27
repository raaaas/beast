import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransportBar } from "../src/ui/play/TransportBar";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderBar(onBpm = vi.fn()) {
  render(
    <TransportBar
      bpm={132}
      cycle={0}
      pos={0}
      volume={0.85}
      status="ready"
      transport="running"
      latencyMs={null}
      onBpm={onBpm}
      onVolume={() => {}}
      onPanic={() => {}}
      onTouch={() => {}}
      onStop={() => {}}
      onPause={() => {}}
      onResume={() => {}}
    />,
  );
  return screen.getByRole("button", { name: "TAP" });
}

describe("tap tempo", () => {
  it("uses the median of the last four gaps, not an average", () => {
    const onBpm = vi.fn();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const tap = renderBar(onBpm);

    for (const time of [0, 500, 970, 1440, 1910]) {
      now = time;
      fireEvent.click(tap);
    }

    // Gaps: 500, 470, 470, 470 -> median 470ms -> 127.7 BPM.
    expect(onBpm).toHaveBeenCalledTimes(3);
    expect(onBpm).toHaveBeenLastCalledWith(127.7);
  });

  it("does not update before two gaps and begins a new phrase after a long pause", () => {
    const onBpm = vi.fn();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const tap = renderBar(onBpm);

    for (const time of [0, 470]) {
      now = time;
      fireEvent.click(tap);
    }
    expect(onBpm).not.toHaveBeenCalled();

    now = 3470; // 3.0s gap is a new phrase, not a 0.0 BPM measurement
    fireEvent.click(tap);
    now = 3940;
    fireEvent.click(tap);
    now = 4410;
    fireEvent.click(tap);

    expect(onBpm).toHaveBeenCalledTimes(1);
    expect(onBpm).toHaveBeenLastCalledWith(127.7);
  });

  it("clamps tap tempo to 60..200", () => {
    const onBpm = vi.fn();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const tap = renderBar(onBpm);

    for (const time of [0, 100, 200]) {
      now = time;
      fireEvent.click(tap);
    }
    expect(onBpm).toHaveBeenLastCalledWith(200);
  });
});
