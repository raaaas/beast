// Smoke test: the M0 shell renders and shows the group tokens.
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/ui/App";

afterEach(cleanup);

describe("App (M0 shell)", () => {
  it("renders the title and all six group lanes", () => {
    render(<App />);
    expect(screen.getByText("BEAST")).toBeTruthy();
    for (const g of ["drums", "bass", "synth", "sample", "fx", "ai"]) {
      expect(screen.getByText(g)).toBeTruthy();
    }
  });
});
