import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryProjectStore } from "../src/state/projectStore";
import { App } from "../src/ui/App";

afterEach(cleanup);

function accessibleName(element: Element): string {
  const aria = element.getAttribute("aria-label") ?? element.getAttribute("aria-labelledby");
  const title = element.getAttribute("title");
  return `${aria ?? ""}${title ?? ""}${element.textContent ?? ""}`.trim();
}

describe("M8 rendered accessibility audit", () => {
  it("has no sub-12px text classes or unnamed icon controls on any screen", () => {
    render(<App store={new MemoryProjectStore()} />);
    const nav = screen.getByRole("navigation");
    const violations: string[] = [];
    for (const tab of ["DAW", "PLAY", "CODE", "LIBRARY", "MIXER", "AI", "SET"]) {
      fireEvent.click(within(nav).getByRole("button", { name: tab }));
      for (const element of document.querySelectorAll<Element>("[class]")) {
        const cls = element.getAttribute("class") ?? "";
        for (const match of cls.matchAll(/text-\[(\d+)px\]/g)) {
          if (Number(match[1]) < 12) violations.push(`${tab}: ${cls}`);
        }
      }
      for (const control of document.querySelectorAll<HTMLElement>(
        'button, [role="button"], [role="switch"], [role="slider"], select, input',
      )) {
        if (control.getAttribute("type") === "hidden") continue;
        if (control.closest("[aria-hidden='true']")) continue;
        if (!accessibleName(control)) violations.push(`${tab}: unnamed ${control.outerHTML.slice(0, 80)}`);
      }
    }
    expect([...new Set(violations)]).toEqual([]);
  });

  it("exposes the reduce-motion and licensing settings in SET", async () => {
    render(<App store={new MemoryProjectStore()} />);
    fireEvent.click(screen.getByRole("button", { name: "SET" }));
    const toggle = screen.getByRole("switch", { name: "Reduce motion" });
    expect(toggle).toBeTruthy();
    expect(screen.getByText(/TRANSCRIPTION NOTICE/)).toBeTruthy();
    expect(screen.getByText(/piatra-automation\/strudel-snippets/i)).toBeTruthy();
    expect(screen.getByText(/AUTOSAVE ON/)).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(document.querySelector('[data-reduce-motion="true"]')).toBeTruthy(),
    );
  });
});
