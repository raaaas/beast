import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryProjectStore } from "../src/state/projectStore";
import { App } from "../src/ui/App";

afterEach(cleanup);

describe("Studio shell navigation", () => {
  it("switches all live screens and keeps AI reachable", () => {
    render(<App store={new MemoryProjectStore()} />);
    const nav = screen.getByRole("navigation");

    const library = within(nav).getByRole("button", { name: "LIBRARY" }) as HTMLButtonElement;
    const ai = within(nav).getByRole("button", { name: "AI" }) as HTMLButtonElement;
    expect(library.disabled).toBe(false);
    expect(ai.disabled).toBe(false);
    expect(screen.queryByText("M5")).toBeNull();

    fireEvent.click(within(nav).getByRole("button", { name: "CODE" }));
    expect(screen.getByRole("textbox", { name: /Code for/ })).toBeTruthy();

    fireEvent.click(within(nav).getByRole("button", { name: "LIBRARY" }));
    expect(screen.getByRole("heading", { name: "LIBRARY" })).toBeTruthy();
    // Library emptied by owner decision 2026-11-28: no collection cards, no import UI.
    expect(screen.queryByText(/Strudel Snippets/i)).toBeNull();
    expect(screen.queryByText(/Human Drum Patterns/i)).toBeNull();
    expect(screen.queryByText(/Human Songs/i)).toBeNull();
    expect(screen.queryByText(/OPEN IN CODE/i)).toBeNull();
    expect(screen.getByText("EMPTY")).toBeTruthy();

    // The CODE screen pattern browser is reached from CODE itself, not the Library.
    fireEvent.click(within(nav).getByRole("button", { name: "CODE" }));
    fireEvent.click(screen.getByRole("button", { name: /PATTERNS/i }));
    expect(screen.getByRole("tab", { name: /DRUM PATTERNS/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /DRUM PATTERNS/ }));
    expect(screen.getByRole("button", { name: /Amen, Amen, valid, LVM/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close patterns" }));

    fireEvent.click(within(nav).getByRole("button", { name: "MIXER" }));
    expect(screen.getByText("CHANNEL STRIPS")).toBeTruthy();
    expect(screen.getByText("ACTIVE 8/8")).toBeTruthy();

    fireEvent.click(within(nav).getByRole("button", { name: "AI" }));
    expect(screen.getByRole("tab", { name: "PROMPT" })).toBeTruthy();
    expect(screen.getByText("AI MAY TOUCH")).toBeTruthy();

    fireEvent.click(within(nav).getByRole("button", { name: "SET" }));
    expect(screen.getByText("SAVED SETS")).toBeTruthy();
    expect(screen.getByRole("button", { name: "SAVE PROJECT" })).toBeTruthy();

    fireEvent.click(within(nav).getByRole("button", { name: "PLAY" }));
    expect(screen.getByRole("button", { name: /OFFBEAT, drums, idle/ })).toBeTruthy();
  });
});
