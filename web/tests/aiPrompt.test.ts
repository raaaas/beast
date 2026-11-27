import { describe, expect, it } from "vitest";
import { buildSystemPrompt, buildUserPrompt, retryInstruction } from "../src/ai/prompt";

describe("edit protocol prompt", () => {
  it("uses the SPEC section 6 system template", () => {
    expect(buildSystemPrompt({ bpm: 132, key: "Am", group: "bass" })).toBe(
      'You write Strudel live-coding patterns for techno. Reply with ONE code block containing the full new pattern and nothing else. One expression, no "$:", no comments, no semicolons. Keep the same instrument unless asked. Tempo 132 bpm, key Am, group bass.',
    );
  });

  it("contains current code, one instruction and tiny context", () => {
    const user = buildUserPrompt('s("sbd")', "make it darker", {
      bpm: 128,
      key: "F minor",
      group: "drums",
    });
    expect(user).toContain('s("sbd")');
    expect(user).toContain("Instruction: make it darker");
    expect(user).toContain("bpm=128, key=F minor, group=drums");
    expect(retryInstruction(user, "Unexpected token")).toContain(
      "previous replacement failed validation with: Unexpected token",
    );
  });
});
