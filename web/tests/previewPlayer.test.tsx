import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePreviewPlayer } from "../src/ui/library/usePreviewPlayer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

class FakeSource {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  connected: unknown = null;
  started = false;
  stopped = false;
  connect(node: unknown) {
    this.connected = node;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onended?.();
  }
  disconnect() {}
}

function fakeAudioContext(overrides: Partial<{ fail: boolean }> = {}) {
  const sources: FakeSource[] = [];
  const destination = { name: "destination" };
  const context = {
    state: "suspended",
    destination,
    resume: vi.fn(async () => {
      context.state = "running";
    }),
    decodeAudioData: vi.fn(async () => {
      if (overrides.fail) throw new Error("bad wav");
      return { duration: 1 };
    }),
    createBufferSource: vi.fn(() => {
      const source = new FakeSource();
      sources.push(source);
      return source;
    }),
  };
  return { context, sources, destination };
}

function Harness({ load }: { load: () => Promise<Uint8Array> }) {
  const preview = usePreviewPlayer();
  return (
    <div>
      <button type="button" onClick={() => void preview.play("pack:one", load)}>
        PLAY
      </button>
      <span data-testid="playing">{preview.playing ?? ""}</span>
      {preview.error && <span role="alert">{preview.error}</span>}
    </div>
  );
}

describe("sample preview player", () => {
  it("decodes the blob and plays straight into destination without the scheduler", async () => {
    const fake = fakeAudioContext();
    vi.stubGlobal("AudioContext", vi.fn(() => fake.context));
    const load = vi.fn(async () => new Uint8Array([82, 73, 70, 70]));

    render(<Harness load={load} />);
    fireEvent.click(screen.getByRole("button", { name: "PLAY" }));

    await waitFor(() => expect(screen.getByTestId("playing").textContent).toBe("pack:one"));
    expect(load).toHaveBeenCalledTimes(1);
    expect(fake.context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(fake.context.resume).toHaveBeenCalled();
    expect(fake.sources[0]?.started).toBe(true);
    expect(fake.sources[0]?.connected).toBe(fake.destination);

    fake.sources[0]?.onended?.();
    await waitFor(() => expect(screen.getByTestId("playing").textContent).toBe(""));
  });

  it("reports a decode failure without leaving a playing indicator", async () => {
    const fake = fakeAudioContext({ fail: true });
    vi.stubGlobal("AudioContext", vi.fn(() => fake.context));
    render(<Harness load={async () => new Uint8Array([0])} />);
    fireEvent.click(screen.getByRole("button", { name: "PLAY" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("bad wav"));
    expect(screen.getByTestId("playing").textContent).toBe("");
  });
});
