import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryLibraryStore } from "../src/lib/libraryStore";
import {
  buildPackSamples,
  padsForPack,
  readPackSample,
  readPackZip,
  releasePackSamples,
  sampleName,
} from "../src/lib/pack";
import { PackCard } from "../src/ui/library/PackCard";
import { makeZip } from "./helpers/zipFixture";

afterEach(cleanup);

const PACK = {
  format: 1,
  id: "abc123abc123",
  slug: "demo",
  title: "Demo Track",
  artist: "BEAST",
  bpm: 128,
  key: "A minor",
  bars: 16,
  duration_s: 30,
  sections: [{ label: "drop", start_bar: 1, end_bar: 16, energy: 0.8 }],
  stems: ["drums"],
  loops: [{ file: "loops/demo_drums_drop_4bars.wav", stem: "drums", section: "drop", bars: 4 }],
  warnings: ["stems unavailable; loops use the original mix"],
};

const PADS = [
  {
    id: "demo_drums_drop_4bars",
    col: 0,
    row: 0,
    label: "DRUM 4B",
    group: "drums",
    kind: "sample",
    code: 's("demo_drums_drop_4bars").loopAt(4)',
    mode: "loop",
    quantize: "cycle",
    locked: false,
    aiTouched: false,
    sampleRef: "demo_drums_drop_4bars",
    source: "code",
  },
];

const WAV_BYTES = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0]);

function fixtureZip(deflate = false) {
  return makeZip([
    { name: "pack.json", data: JSON.stringify(PACK), deflate },
    { name: "pads.json", data: JSON.stringify(PADS), deflate },
    { name: "grid.txt", data: "#BEAST-GRID v1 bpm=128 key=Am steps=16\nbar 1\nK: x...x...x...x...\n", deflate },
    { name: "loops/demo_drums_drop_4bars.wav", data: WAV_BYTES, deflate },
  ]);
}

function mockObjectUrls() {
  const urls: string[] = [];
  const create = vi.fn(() => `blob:${urls.length}`);
  const revoke = vi.fn();
  Object.defineProperty(URL, "createObjectURL", { value: create, configurable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: revoke, configurable: true });
  return { urls, create, revoke };
}

describe("beastpack import", () => {
  it("reads stored and deflated zips, manifest, pads and grid", async () => {
    for (const deflate of [false, true]) {
      const pack = await readPackZip(fixtureZip(deflate));
      expect(pack.manifest.title).toBe("Demo Track");
      expect(pack.grid).toContain("#BEAST-GRID v1");
      expect(pack.pads).toHaveLength(1);
      expect(pack.files[0]).toMatchObject({
        path: "loops/demo_drums_drop_4bars.wav",
        type: "audio/wav",
      });
      // Index only: the wav stays compressed inside the stored Blob.
      expect(pack.files[0]?.size).toBe(WAV_BYTES.byteLength);
    }
  });

  it("rejects paths outside the pack and missing manifests", async () => {
    const unsafe = makeZip([{ name: "../evil.txt", data: "x" }]);
    await expect(readPackZip(unsafe)).rejects.toThrow(/unsafe ZIP path/);
    await expect(readPackZip(makeZip([{ name: "readme.txt", data: "x" }]))).rejects.toThrow(/pack.json/);
  });

  it("maps pads and builds the Strudel sample map lazily on demand", async () => {
    const pack = await readPackZip(fixtureZip(true));
    const pads = padsForPack(pack);
    expect(pads[0]?.id).toBe("demo:demo_drums_drop_4bars");
    expect(pads[0]?.code).toContain(".loopAt(4)");

    const { create, revoke } = mockObjectUrls();
    const name = sampleName(pack.manifest.loops[0]!.file);
    const samples = await buildPackSamples(pack, [name]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(samples.map[name]).toEqual(["blob:0"]);
    expect(samples.urls).toHaveLength(1);
    expect(await readPackSample(pack, name)).toMatchObject({ type: "audio/wav" });

    releasePackSamples(samples.urls);
    expect(revoke).toHaveBeenCalledWith("blob:0");
  });

  it("renders the grid.txt text view and the sample list", async () => {
    const pack = await readPackZip(fixtureZip());
    const onPreview = vi.fn();
    const onAdd = vi.fn();
    render(
      <PackCard
        pack={pack}
        playing={`${pack.id}:demo_drums_drop_4bars`}
        onGenerate={() => {}}
        onRemove={() => {}}
        onPreview={onPreview}
        onAdd={onAdd}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "GRID.TXT" }));
    expect(screen.getByText(/BEAST-GRID v1/)).toBeTruthy();
    expect(screen.getByText(/stems unavailable/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "SAMPLES (1)" }));
    expect(screen.getByText("demo_drums_drop_4bars")).toBeTruthy();
    expect(screen.getByLabelText("Playing demo_drums_drop_4bars")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview demo_drums_drop_4bars" }));
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ name: "demo_drums_drop_4bars" }));
    fireEvent.click(screen.getByRole("button", { name: "Add demo_drums_drop_4bars to pad" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ name: "demo_drums_drop_4bars" }));
  });

  it("round-trips the pack list through the in-memory library store", async () => {
    const pack = await readPackZip(fixtureZip());
    const store = new MemoryLibraryStore();
    await store.save(pack);
    const list = await store.list();
    expect(list[0]?.manifest.slug).toBe("demo");
    expect(list[0]?.files[0]?.compressedSize).toBe(pack.files[0]?.compressedSize);
    expect(list[0]?.zip.size).toBe(pack.zip.size);
    list[0]!.manifest.title = "mutated";
    expect((await store.list())[0]?.manifest.title).toBe("Demo Track");
  });
});
