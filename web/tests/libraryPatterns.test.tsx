import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryScreen } from "../src/ui/library/LibraryScreen";
import type { Studio } from "../src/ui/studio/useStudio";

const loadSamples = vi.fn(async (_map: Record<string, string[]> | string) => {});
const importPads = vi.fn(() => []);
const flash = vi.fn();

function fakeStudio(): Studio {
  return {
    engine: { loadSamples },
    importPads,
    flash,
  } as unknown as Studio;
}

beforeEach(() => {
  loadSamples.mockClear();
  importPads.mockClear();
  flash.mockClear();
  vi.stubGlobal("indexedDB", undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("code-first Library", () => {
  it("leads with the vendored pattern collection and its sidecar counts", () => {
    const onOpenCode = vi.fn();
    render(<LibraryScreen studio={fakeStudio()} onOpenCode={onOpenCode} />);

    expect(screen.getByRole("heading", { name: "LIBRARY" })).toBeTruthy();
    const collection = screen.getByRole("region", { name: "Pattern collections" });
    expect(within(collection).getByRole("heading", { name: "Strudel Snippets" })).toBeTruthy();
    expect(within(collection).getByText("113")).toBeTruthy();
    expect(within(collection).getByText("105")).toBeTruthy();
    expect(within(collection).getByText("99")).toBeTruthy();
    expect(within(collection).getByText("32")).toBeTruthy();
    expect(within(collection).getByText(/piatra-automation\/strudel-snippets/)).toBeTruthy();
    expect(within(collection).getAllByText(/AGPL-3.0/)).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "OPEN IN CODE" }));
    expect(onOpenCode).toHaveBeenCalledTimes(1);
  });

  it("has no wav-pack-first UI and keeps import pack secondary", () => {
    render(<LibraryScreen studio={fakeStudio()} onOpenCode={() => {}} />);

    expect(screen.queryByText(/STARTER PACK/i)).toBeNull();
    expect(screen.queryByText(/drumabuse/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /IMPORT \d+ HATS/i })).toBeNull();
    const importButton = screen.getByRole("button", { name: "IMPORT PACK" });
    expect(importButton.getAttribute("title")).toContain("future MCP stem packs");
    expect(screen.getByText(/PATTERNS ARE THE INSTRUMENT — OPEN CODE TO BROWSE 113 PATTERNS\./)).toBeTruthy();
  });

  it("keeps the generic pack picker wired to the file input", () => {
    render(<LibraryScreen studio={fakeStudio()} onOpenCode={() => {}} />);
    expect(screen.getByLabelText("Import beastpack")).toBeTruthy();
  });
});
