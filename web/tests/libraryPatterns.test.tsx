import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { LibraryScreen } from "../src/ui/library/LibraryScreen";

afterEach(cleanup);

describe("Library (emptied by owner decision 2026-11-28)", () => {
  it("has NO pattern collection cards, no import UI, no pack UI", () => {
    render(<LibraryScreen />);
    expect(screen.getByText("LIBRARY")).toBeTruthy();
    expect(screen.getByText("EMPTY")).toBeTruthy();
    for (const banned of [
      /Strudel Snippets/i,
      /Human Drum Patterns/i,
      /Human Songs/i,
      /OPEN IN CODE/i,
      /IMPORT/i,
      /PACK/i,
    ]) {
      expect(screen.queryByText(banned)).toBeNull();
    }
  });
});
