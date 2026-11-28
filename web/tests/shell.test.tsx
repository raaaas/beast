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
    expect(screen.getByRole("button", { name: "IMPORT PACK" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Strudel Snippets" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "OPEN IN CODE" }));
    const search = screen.getByLabelText("Search patterns") as HTMLInputElement;
    expect(document.activeElement).toBe(search);
    expect(screen.getByRole("button", { name: /Techno Template/ })).toBeTruthy();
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
