import { describe, expect, it, vi } from "vitest";
import { AiController, type AiDeps } from "../src/ai/controller";
import { MockModel } from "../src/ai/model";
import { createDemoProject } from "../src/state/demoProject";
import { updatePad } from "../src/state/projectActions";
import type { Pad, Project } from "../src/state/types";

function projectWithAi(): Project {
  const project = createDemoProject();
  project.channels = project.channels.map((channel) => ({ ...channel, aiAllowed: true }));
  return project;
}

function makeHarness() {
  let project = projectWithAi();
  const validated = new Set<string>();
  const applies: { padId: string; code: string }[] = [];
  const validate = vi.fn(async (code: string) => {
    const ok = !code.includes('s("bd"');
    if (ok) validated.add(code);
    return ok ? { ok: true } : { ok: false, error: "syntax error" };
  });
  const applyCode = vi.fn(async (pad: Pad, code: string) => {
    applies.push({ padId: pad.id, code });
    project = updatePad(project, pad.id, { code });
    return true;
  });
  const deps: AiDeps = {
    getProject: () => project,
    getActivePadIds: () => ["offbeat"],
    nowCycle: () => 0,
    validate,
    applyCode,
    lockPad: (padId) => {
      project = updatePad(project, padId, { locked: true });
    },
  };
  return {
    deps,
    get project() {
      return project;
    },
    validated,
    applies,
    validate,
    applyCode,
  };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("AiController validation and proposals", () => {
  it("extracts, validates and retries once before proposing", async () => {
    const env = makeHarness();
    const controller = new AiController(env.deps, new MockModel({ badOnce: true }));
    const proposal = await controller.prompt("make it darker", "offbeat");
    expect(proposal?.status).toBe("pending");
    expect(controller.getState().proposals[0]?.padId).toBe("offbeat");
    expect(env.applyCode).not.toHaveBeenCalled();
    expect(env.validate).toHaveBeenCalledTimes(2);
    expect(proposal?.after).not.toBe('s("bd"');
    if (proposal) await controller.accept(proposal.id);
    expect(env.applyCode).toHaveBeenCalledTimes(1);
    expect(env.validated.has(env.applies[0]?.code ?? "")).toBe(true);
  });

  it("never applies always-invalid code", async () => {
    const env = makeHarness();
    const controller = new AiController(env.deps, new MockModel({ badAlways: true }));
    const proposal = await controller.prompt("break it", "offbeat");
    expect(proposal).toBeNull();
    expect(env.applyCode).not.toHaveBeenCalled();
    expect(controller.getState().lastError).toBe("AI COULD NOT CHANGE THIS PAD");
  });

  it("only touches unlocked pads in AI-allowed columns", async () => {
    const env = makeHarness();
    env.project.channels = env.project.channels.map((channel) => ({ ...channel, aiAllowed: false }));
    const controller = new AiController(env.deps, new MockModel());
    expect(await controller.prompt("anything")).toBeNull();
    expect(controller.getState().lastError).toContain("NO ELIGIBLE PAD");

    const env2 = makeHarness();
    env2.deps.lockPad("offbeat");
    const controller2 = new AiController(env2.deps, new MockModel());
    const proposal = await controller2.prompt("anything", "offbeat");
    expect(proposal?.padId).not.toBe("offbeat");
  });

  it("AUTO auto-accepts but an undo reverts the code", async () => {
    const env = makeHarness();
    const original = env.project.pads.find((pad) => pad.id === "offbeat")?.code;
    const controller = new AiController(env.deps, new MockModel());
    controller.setSettings({ bars: 1 });
    controller.startAuto();
    await settle();
    await controller.tick(1);
    expect(controller.getState().proposals[0]?.status).toBe("accepted");
    expect(controller.getState().proposals[0]?.auto).toBe(true);
    expect(controller.getState().undoCount).toBe(1);
    await controller.undo();
    expect(env.project.pads.find((pad) => pad.id === "offbeat")?.code).toBe(original);
  });

  it("skips a change point when generation is late", async () => {
    const env = makeHarness();
    const controller = new AiController(env.deps, new MockModel({ firstChunkDelayMs: 200 }));
    controller.setSettings({ bars: 1 });
    controller.startAuto();
    await controller.tick(1);
    expect(env.applyCode).not.toHaveBeenCalled();
    expect(controller.getState().skipped).toBe(1);
    controller.stopAuto();
  });
});

describe("AUTO soak", () => {
  it(
    "100 consecutive AUTO changes without an apply error or a missed beat",
    { timeout: 30_000 },
    async () => {
      const env = makeHarness();
      const controller = new AiController(env.deps, new MockModel({ chunkDelayMs: 0 }));
      controller.setSettings({ bars: 1, energy: 0.8, moodX: 0.7, moodY: 0.6 });
      controller.startAuto();
      await settle();
      for (let cycle = 1; cycle <= 100; cycle++) {
        await controller.tick(cycle);
        await settle();
      }
      expect(env.applyCode).toHaveBeenCalledTimes(100);
      expect(env.applies).toHaveLength(100);
      expect(env.applies.every((entry) => env.validated.has(entry.code))).toBe(true);
      expect(controller.getState().skipped).toBe(0);
      expect(controller.getState().accepted).toBe(100);
      controller.stopAuto();
    },
  );
});

describe("TRANSCRIBE", () => {
  it("applies validated grid lanes to eligible pads", async () => {
    const env = makeHarness();
    const controller = new AiController(env.deps, new MockModel());
    const grid = [
      "#BEAST-GRID v1 bpm=132 key=Am steps=16",
      "bar 1",
      "K: x...x...x...x...",
      "S: ....x.......x...",
      "B: a1..a1..c2..a1..",
      "M: e4--....g4--....",
    ].join("\n");
    const count = await controller.transcribe(grid);
    expect(count).toBe(3);
    expect(env.applyCode).toHaveBeenCalledTimes(3);
    expect(env.applies.every((entry) => env.validated.has(entry.code))).toBe(true);
    expect(controller.getState().proposals.every((proposal) => proposal.status === "accepted")).toBe(true);
  });

  it("rejects malformed grid text without applying", async () => {
    const env = makeHarness();
    const controller = new AiController(env.deps, new MockModel());
    expect(await controller.transcribe("#NOPE")).toBe(0);
    expect(env.applyCode).not.toHaveBeenCalled();
    expect(controller.getState().lastError).toContain("GRID ERROR");
  });
});
