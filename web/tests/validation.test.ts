import { afterEach, describe, expect, it, vi } from "vitest";
import { chipFor, debounce } from "../src/ui/code/validation";

afterEach(() => {
  vi.useRealTimers();
});

describe("validation chip", () => {
  it("shows checking, ok and error states", () => {
    expect(chipFor(null).tone).toBe("idle");
    expect(chipFor(null, true)).toEqual({ tone: "checking", text: "CHECKING…" });
    expect(chipFor({ ok: true, eventsPerCycle: 12 })).toEqual({
      tone: "ok",
      text: "OK, 12 EVENTS PER CYCLE",
    });
    expect(chipFor({ ok: true, eventsPerCycle: 2.5 }).text).toBe("OK, 2.5 EVENTS PER CYCLE");
    expect(chipFor({ ok: false, error: "Unexpected token" })).toEqual({
      tone: "error",
      text: "ERROR: Unexpected token",
    });
    expect(chipFor({ ok: false }).tone).toBe("error");
  });
});

describe("debounce", () => {
  it("only calls the latest value after the wait", () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const delayed = debounce((value: string) => calls.push(value), 300);

    delayed.call("a");
    delayed.call("b");
    vi.advanceTimersByTime(299);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual(["b"]);
  });

  it("cancel prevents the pending call", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const delayed = debounce(fn, 300);
    delayed.call("a");
    delayed.cancel();
    vi.advanceTimersByTime(400);
    expect(fn).not.toHaveBeenCalled();
  });
});
