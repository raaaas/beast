import { describe, expect, it } from "vitest";
import { validateCode } from "../src/engine/validator";
import { createDemoProject } from "../src/state/demoProject";

describe("validateCode", () => {
  it("accepts a valid pattern and reports events + preview", async () => {
    const result = await validateCode('s("sbd*4")');
    expect(result.ok).toBe(true);
    expect(result.eventsPerCycle).toBe(4);
    expect(result.preview?.length).toBe(8); // 4 events x 2 queried cycles
    expect(result.preview?.[0]?.start).toBe(0);
  });

  it("rejects a syntax error", async () => {
    const result = await validateCode('s("sbd"');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.error).not.toContain("timed out");
  });

  it("rejects a runtime exception", async () => {
    const result = await validateCode('s("sbd").fast(boom())');
    expect(result.ok).toBe(false);
    expect(result.error).toContain("boom");
  });

  it("accepts the intentional silence pattern", async () => {
    const result = await validateCode("silence");
    expect(result.ok).toBe(true);
    expect(result.eventsPerCycle).toBe(0);
  });

  it("rejects code that does not produce a pattern", async () => {
    const result = await validateCode("1 + 1");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("did not produce a pattern");
  });

  it("accepts every hardcoded demo pad", async () => {
    const pads = createDemoProject().pads;
    expect(pads.length).toBeGreaterThan(20);
    for (const pad of pads) {
      const result = await validateCode(pad.code);
      expect(result.ok, `${pad.id}: ${result.error ?? ""}`).toBe(true);
      expect(result.eventsPerCycle, pad.id).toBeGreaterThan(0);
    }
  });
});
