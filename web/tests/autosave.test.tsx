import { act, cleanup, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoProject } from "../src/state/demoProject";
import { MemoryProjectStore } from "../src/state/projectStore";
import { App } from "../src/ui/App";
import { useAutosave } from "../src/ui/studio/useAutosave";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function AutosaveProbe({
  project,
  save,
  flush,
}: {
  project: ReturnType<typeof createDemoProject>;
  save: (project: ReturnType<typeof createDemoProject>) => Promise<void>;
  flush: () => Promise<void>;
}) {
  useAutosave({ project, hydrated: true, save, flush });
  return null;
}

describe("crash-safe autosave", () => {
  it("debounces project changes and flushes on pagehide", async () => {
    vi.useFakeTimers();
    const save = vi.fn(async (_project: ReturnType<typeof createDemoProject>) => {});
    const flush = vi.fn(async () => {});
    const first = createDemoProject();
    const second = { ...first, master: { ...first.master, bpm: 140 } };
    const { rerender } = render(<AutosaveProbe project={first} save={save} flush={flush} />);

    act(() => { vi.advanceTimersByTime(2000); });
    expect(save).not.toHaveBeenCalled();
    rerender(<AutosaveProbe project={second} save={save} flush={flush} />);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(save).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(500); });
    await act(async () => { await Promise.resolve(); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0]).toMatchObject({ master: { bpm: 140 } });

    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("recovers a newer autosave over an older manual save", async () => {
    const store = new MemoryProjectStore();
    const manual = createDemoProject();
    manual.master.bpm = 120;
    await store.save(manual, "MANUAL");
    const auto = createDemoProject();
    auto.master.bpm = 140;
    await new Promise((resolve) => setTimeout(resolve, 2));
    await store.saveAutosave(auto);

    render(<App store={store} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Set tempo by tapping" }).textContent).toContain("140"),
    );
  });

  it("keeps a newer manual save over an older autosave", async () => {
    const store = new MemoryProjectStore();
    const auto = createDemoProject();
    auto.master.bpm = 120;
    await store.saveAutosave(auto);
    await new Promise((resolve) => setTimeout(resolve, 2));
    const manual = createDemoProject();
    manual.master.bpm = 150;
    await store.save(manual, "MANUAL");

    render(<App store={store} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Set tempo by tapping" }).textContent).toContain("150"),
    );
  });

  it("keeps the autosave slot out of the named save list", async () => {
    const store = new MemoryProjectStore();
    await store.save(createDemoProject(), "NAMED");
    await store.saveAutosave(createDemoProject());
    expect((await store.list()).map((item) => item.name)).toEqual(["NAMED"]);
    expect((await store.loadAutosave())?.name).toBe("AUTOSAVE");
  });

  it("falls back to a manual save and shows a notice when autosave JSON is corrupt", async () => {
    const store = new MemoryProjectStore();
    const manual = createDemoProject();
    manual.master.bpm = 124;
    await store.save(manual, "MANUAL");
    store.loadAutosave = async () => {
      throw new Error("Invalid project JSON: corrupt autosave");
    };

    render(<App store={store} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Set tempo by tapping" }).textContent).toContain("124"),
    );
    screen.getByRole("button", { name: "SET" }).click();
    await waitFor(() => expect(screen.getByText(/AUTOSAVE WAS CORRUPT/)).toBeTruthy());
  });

  it("falls back to the demo set when a corrupt autosave has no manual save", async () => {
    const store = new MemoryProjectStore();
    store.loadAutosave = async () => {
      throw new Error("Invalid project JSON: corrupt autosave");
    };
    render(<App store={store} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Set tempo by tapping" }).textContent).toContain("132"),
    );
    screen.getByRole("button", { name: "SET" }).click();
    await waitFor(() => expect(screen.getByText(/DEMO SET LOADED/)).toBeTruthy());
  });
});
