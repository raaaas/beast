import { describe, expect, it } from "vitest";
import { mixerApplyMode } from "../src/ui/mixer/mixerQuantize";

describe("mixer apply quantize", () => {
  it("uses now while a control is dragged and cycle on release", () => {
    expect(mixerApplyMode(true)).toBe("now");
    expect(mixerApplyMode(false)).toBe("cycle");
  });
});
