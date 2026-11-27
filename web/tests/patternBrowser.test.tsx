import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PatternBrowser } from "../src/ui/code/PatternBrowser";

afterEach(cleanup);

function renderBrowser(locked = false) {
  const onLoad = vi.fn();
  const onClose = vi.fn();
  render(<PatternBrowser locked={locked} onLoad={onLoad} onClose={onClose} />);
  return { onLoad, onClose };
}

function search(value: string) {
  fireEvent.input(screen.getByLabelText("Search patterns"), { target: { value } });
}

describe("PatternBrowser", () => {
  it("renders the category tree and filters by name/category", () => {
    renderBrowser();
    const nav = screen.getByRole("navigation", { name: "Pattern categories" });
    expect(within(nav).getByRole("button", { name: "First Patterns" })).toBeTruthy();
    expect(within(nav).getByRole("button", { name: "Drum Patterns" })).toBeTruthy();
    expect(within(nav).getAllByRole("button")).toHaveLength(33);

    search("techno");
    expect(screen.getByRole("button", { name: /Techno Beat/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Techno Template/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Hello Drums/ })).toBeNull();
    expect(screen.getByText(/2 \/ 113 patterns/)).toBeTruthy();
  });

  it("loads valid rows and disables network/invalid/invalid rows", () => {
    const { onLoad } = renderBrowser();
    search("Techno Template");
    fireEvent.click(screen.getByRole("button", { name: /Techno Template/ }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad.mock.calls[0]?.[0]).toContain('s("bd(3,8)")');

    search("Chop Sample");
    const network = screen.getByRole("button", { name: /Chop Sample/ }) as HTMLButtonElement;
    expect(network.disabled).toBe(true);
    expect(network.title).toContain("needs external samples");

    search("Ambient Pad");
    const invalid = screen.getByRole("button", { name: /Ambient Pad/ }) as HTMLButtonElement;
    expect(invalid.disabled).toBe(true);
    expect(invalid.title).toContain("reverb");
  });

  it("does not load into a locked pad and shows the attribution", () => {
    const { onLoad } = renderBrowser(true);
    expect(screen.getByText("PAD LOCKED")).toBeTruthy();
    search("Techno Template");
    const row = screen.getByRole("button", { name: /Techno Template/ }) as HTMLButtonElement;
    expect(row.disabled).toBe(true);
    fireEvent.click(row);
    expect(onLoad).not.toHaveBeenCalled();
    expect(screen.getByText(/piatra-automation\/strudel-snippets/)).toBeTruthy();
  });
});
