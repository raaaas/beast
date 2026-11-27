import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryScreen } from "../src/ui/library/LibraryScreen";
import type { Studio } from "../src/ui/studio/useStudio";

const STARTER = resolve(process.cwd(), "public/packs/starter.beastpack.zip");

let loadSamples: ReturnType<typeof vi.fn>;
let importPads: ReturnType<typeof vi.fn>;
let flash: ReturnType<typeof vi.fn>;

function fakeStudio(): Studio {
  return {
    engine: { loadSamples },
    importPads,
    flash,
  } as unknown as Studio;
}

beforeEach(() => {
  loadSamples = vi.fn(async (_map: Record<string, string[]> | string) => {});
  importPads = vi.fn();
  flash = vi.fn();
  vi.stubGlobal("indexedDB", undefined);
  Object.defineProperty(URL, "createObjectURL", {
    value: vi.fn(() => "blob:starter"),
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: vi.fn(),
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("starter pack import", () => {
  it("fetches the bundled relative pack, imports it and generates pads", async () => {
    const bytes = readFileSync(STARTER);
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(bytes), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<LibraryScreen studio={fakeStudio()} />);
    const button = await screen.findByRole("button", { name: "STARTER PACK" });
    fireEvent.click(button);

    await screen.findByRole("heading", { name: "BEAST Starter" });
    expect(fetchMock).toHaveBeenCalledWith("/packs/starter.beastpack.zip");
    expect(screen.queryByRole("button", { name: "STARTER PACK" })).toBeNull();
    expect(flash).toHaveBeenCalledWith("IMPORTED BEAST Starter");

    fireEvent.click(screen.getByRole("button", { name: "GENERATE PADS" }));
    await waitFor(() => expect(loadSamples).toHaveBeenCalled());
    const map = loadSamples.mock.calls[0]?.[0] as Record<string, string[]>;
    expect(Object.keys(map)).toContain("starter-techno_drums_techno_4bars");
    expect(importPads).toHaveBeenCalled();
    const pads = importPads.mock.calls[0]?.[0] as { sampleRef?: string }[];
    expect(pads.some((pad) => pad.sampleRef === "starter-techno_drums_techno_4bars")).toBe(true);
  });

  it("reports a fetch failure with a toast and console error", async () => {
    const fetchMock = vi.fn(async () => new Response("missing", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<LibraryScreen studio={fakeStudio()} />);
    fireEvent.click(await screen.findByRole("button", { name: "STARTER PACK" }));

    await screen.findByText(/starter pack fetch failed: HTTP 404/);
    expect(errorSpy).toHaveBeenCalled();
    expect(flash).toHaveBeenCalledWith("STARTER PACK FAILED — SEE CONSOLE");
  });
});
