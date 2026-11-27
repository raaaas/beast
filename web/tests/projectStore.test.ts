import { describe, expect, it, vi } from "vitest";
import { createDemoProject } from "../src/state/demoProject";
import { MemoryProjectStore } from "../src/state/projectStore";
import { deserializeProject, serializeProject } from "../src/state/serialize";
import type { DrumsModel } from "../src/state/types";

describe("project serialization", () => {
  it("round-trips every pad, scene, channel and master field", () => {
    const project = createDemoProject();
    project.reduceMotion = true;
    const pad = project.pads[0];
    if (!pad) throw new Error("demo project has no pads");
    pad.sampleRef = "pack-01/stab.wav";
    pad.visualHash = "abc123";
    const visual: DrumsModel = {
      type: "drums",
      steps: 16,
      swing: 0.12,
      lanes: [{ sample: "sbd", hits: [1, 0, 2, 0] }],
    };
    pad.visual = visual;

    const restored = deserializeProject(serializeProject(project));
    expect(restored).toEqual(project);
    expect(restored.pads[0]?.visual).toEqual(visual);
    expect(restored.scenes).toHaveLength(6);
    expect(restored.channels).toHaveLength(8);
    expect(restored.reduceMotion).toBe(true);
  });

  it("rejects malformed JSON and unsupported versions", () => {
    expect(() => deserializeProject("{nope")).toThrow(/Invalid project JSON/);
    expect(() => deserializeProject('{"version":2}')).toThrow(/version must be 1/);
  });

  it("rejects a pad with a missing required field", () => {
    const project = createDemoProject();
    const pad = project.pads[0];
    if (!pad) throw new Error("demo project has no pads");
    const broken = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
    delete (broken.pads as Record<string, unknown>[])[0]?.code;
    expect(() => deserializeProject(broken)).toThrow(/pads\[0\]\.code/);
  });
});

describe("MemoryProjectStore", () => {
  it("saves, loads by id/latest and lists saved sets", async () => {
    const store = new MemoryProjectStore();
    const project = createDemoProject();
    const first = await store.save(project, "SET A");
    const second = await store.save(project, "SET B");

    expect(await store.list()).toHaveLength(2);
    expect((await store.load(first.id))?.name).toBe("SET A");
    expect((await store.load())?.id).toBe(second.id);
    expect(await store.load("missing")).toBeNull();
  });

  it("orders the list newest first", async () => {
    vi.useFakeTimers();
    const store = new MemoryProjectStore();
    const project = createDemoProject();
    vi.setSystemTime(1_000);
    await store.save(project, "OLD");
    vi.setSystemTime(2_000);
    await store.save(project, "NEW");
    vi.useRealTimers();

    const list = await store.list();
    expect(list.map((item) => item.name)).toEqual(["NEW", "OLD"]);
  });

  it("hands out isolated copies on save/load/list", async () => {
    const store = new MemoryProjectStore();
    const project = createDemoProject();
    await store.save(project, "COPY TEST");
    project.master.bpm = 199;
    project.pads[0]!.label = "MUTATED";

    const loaded = await store.load();
    expect(loaded?.project.master.bpm).toBe(132);
    expect(loaded?.project.pads[0]?.label).not.toBe("MUTATED");

    if (!loaded) throw new Error("expected a saved project");
    loaded.project.pads[0]!.label = "LOADED MUTATION";
    const again = await store.load();
    expect(again?.project.pads[0]?.label).not.toBe("LOADED MUTATION");
  });
});
