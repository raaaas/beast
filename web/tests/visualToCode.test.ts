import { describe, expect, it } from "vitest";
import { toCode } from "../src/engine/visual/toCode";
import { hashCodeBody, withHashHeader } from "../src/engine/visual/hash";
import { canOpenVisualEditor, isVisualInSync, keepCodePatch, regenerateVisual } from "../src/engine/visual/pad";
import { DRUM_PRESETS, MONO_PRESETS } from "../src/engine/visual/presets";
import { createRng, randomModel } from "../src/engine/visual/random";
import { SCALES, keyAllowed, keyboardKeys, midiToDegree } from "../src/engine/visual/scale";
import { recordNote, putNote, resize, snapStep, toggleHit } from "../src/engine/visual/edit";
import { commit, createHistory, undo } from "../src/engine/visual/history";
import { createDemoProject } from "../src/state/demoProject";
import { validateCode } from "../src/engine/validator";

describe("toCode", () => {
  it("generates the canonical 4X4 drum snapshot", () => {
    expect(toCode(DRUM_PRESETS["4X4"]!)).toBe(
      '// beast:visual v1 109f4f86\nstack(s("sbd").struct("x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~").gain("1 0.7 0.7 0.7 0.7 0.7 0.7 0.7 1 0.7 0.7 0.7 0.7 0.7 0.7 0.7"), s("white").struct("~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~").gain(0.8), s("pink").struct("~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~").gain(0.8)).swingBy(0.08, 4)',
    );
  });

  it("generates the canonical ACID 303 mono snapshot", () => {
    expect(toCode(MONO_PRESETS["ACID 303"]!)).toBe(
      '// beast:visual v1 b359b073\nn("0 ~ 0 ~ 3 ~ 5 ~ 0 ~ 7 ~ 5 ~ 3 ~").scale("F2:minor").s("sawtooth").lpf(900).lpq(12).lpenv(0.55).decay(0.12).distort(0.2).gain("0.8 0.576 0.576 0.576 0.576 0.576 0.8 0.576 0.576 0.576 0.576 0.576 0.576 0.576 0.8 0.576")',
    );
  });

  it("applies detune/A4 as exact frequencies (stock .detune is supersaw-only)", () => {
    const tuned = { ...MONO_PRESETS["ACID 303"]!, a4: 432 as const, detuneCents: 10 };
    const code = toCode(tuned);
    expect(code).toContain('.freq("');
    expect(code).not.toBe(toCode(MONO_PRESETS["ACID 303"]!));
  });

  it("hashes only the body and is stable across repeat generation", () => {
    const model = MONO_PRESETS.REESE!;
    const code = toCode(model);
    expect(code).toBe(toCode(model));
    expect(hashCodeBody(code)).toBe(code.split("\n")[0]?.split(" ").at(-1));
    expect(withHashHeader("silence")).toMatch(/^\/\/ beast:visual v1 [0-9a-f]{8}\nsilence$/);
  });
});

describe("visual pad hash / hand-edit rule", () => {
  const model = DRUM_PRESETS["PSY KICK"]!;

  function pad(code: string) {
    const project = createDemoProject();
    const target = project.pads.find((item) => item.id === "offbeat")!;
    return {
      ...target,
      source: "visual" as const,
      visual: model,
      visualHash: hashCodeBody(code),
      code,
    };
  }

  it("opens editable when stored hash matches the generated body", () => {
    const current = pad(toCode(model));
    expect(isVisualInSync(current)).toBe(true);
    expect(canOpenVisualEditor(current)).toBe(true);
  });

  it("detects a hand-edited body and a code pad", () => {
    const edited = pad(toCode(model).replace("swingBy", "gain(0.9).swingBy"));
    expect(isVisualInSync(edited)).toBe(false);
    expect(canOpenVisualEditor(edited)).toBe(false);

    const codePad = { ...pad(toCode(model)), source: "code" as const };
    expect(canOpenVisualEditor(codePad)).toBe(false);
  });

  it("KEEP CODE drops the visual model and BACK TO VISUAL restores a matching hash", () => {
    const edited = pad(toCode(model).replace("swingBy", "gain(0.9).swingBy"));
    const kept = { ...edited, ...keepCodePatch() };
    expect(kept.source).toBe("code");
    expect(kept.visual).toBeUndefined();
    expect(canOpenVisualEditor(kept)).toBe(false);

    const regenerated = regenerateVisual(edited);
    expect(regenerated).not.toBeNull();
    expect(regenerated?.code).toBe(toCode(model));
    const restored = { ...edited, code: regenerated!.code, visualHash: regenerated!.hash };
    expect(canOpenVisualEditor(restored)).toBe(true);
  });
});

describe("scale lock and recording", () => {
  it("maps keyboard keys to scale degrees and leaves chromatic keys out", () => {
    const model = MONO_PRESETS["ACID 303"]!;
    const keys = keyboardKeys(model);
    expect(keys[0]?.label).toBe("F2");
    expect(keys[0]?.degree).toBe(0); // F2
    expect(keys[1]?.degree).toBeNull(); // F#2
    expect(keys[2]?.degree).toBe(1); // G2
    expect(keys[3]?.degree).toBe(2); // Ab2
    expect(keys[4]?.degree).toBeNull(); // A2 is out of F minor
    expect(midiToDegree(model, keys[4]!.midi)).toBeNull();
    expect(keyAllowed(null, true)).toBe(false);
    expect(keyAllowed(null, false)).toBe(true);
    expect(keyAllowed(2, true)).toBe(true);
  });

  it("STEP writes at the cursor and advances; LIVE snaps to the nearest 16th", () => {
    const model = MONO_PRESETS["ACID 303"]!;
    const stepped = recordNote(model, 3, "step", 2, 0);
    expect(stepped.model.notes.some((note) => note.step === 2 && note.degree === 3)).toBe(true);
    expect(stepped.cursor).toBe(3);

    const live = recordNote(model, 5, "live", 7, 0.51);
    expect(live.model.notes.some((note) => note.step === 8 && note.degree === 5)).toBe(true);
    expect(live.cursor).toBe(7);
    expect(snapStep(0.99, 16)).toBe(0);
  });

  it("edits steps, resizes lanes and keeps note replacement deterministic", () => {
    const drums = toggleHit(DRUM_PRESETS["4X4"]!, 0, 1);
    expect(drums.lanes[0]?.hits[1]).toBe(1);
    expect(resize(drums, 32).lanes[0]?.hits).toHaveLength(32);
    const mono = putNote(MONO_PRESETS["ACID 303"]!, 4, 9);
    expect(mono.notes.find((note) => note.step === 4)?.degree).toBe(9);
  });
});

describe("undo history", () => {
  it("undoes edits and caps the stack at 50", () => {
    let history = createHistory(0);
    for (let i = 1; i <= 60; i++) history = commit(history, i);
    expect(history.past).toHaveLength(50);
    expect(history.present).toBe(60);
    history = undo(history);
    expect(history.present).toBe(59);
    expect(undo(undo(history)).present).toBe(57);
  });
});

describe("random model acceptance", () => {
  it("validates every required scale name", async () => {
    for (const scale of SCALES) {
      const model = { ...MONO_PRESETS["ACID 303"]!, scale: scale.name };
      const result = await validateCode(toCode(model));
      expect(result.ok, `${scale.name}: ${result.error ?? ""}`).toBe(true);
    }
  });

  it("DICE keeps the current key/scale while randomizing notes and synth", () => {
    const base = MONO_PRESETS["ACID 303"]!;
    const random = randomModel(createRng(99), "mono", base);
    if (random.type !== "mono") throw new Error("expected mono");
    expect(random.root).toBe(base.root);
    expect(random.scale).toBe(base.scale);
    expect(random.octave).toBe(base.octave);
    expect(random.transpose).toBe(base.transpose);
  });

  it(
    "500 seeded random VisualModels all validate with at least one event",
    { timeout: 120_000 },
    async () => {
      const rng = createRng(0xbea57);
      for (let index = 0; index < 500; index++) {
        const model = randomModel(rng, index % 2 === 0 ? "drums" : "mono");
        const result = await validateCode(toCode(model));
        expect(result.ok, `model ${index} (${model.type}): ${result.error ?? ""}`).toBe(true);
        expect(result.eventsPerCycle, `model ${index} (${model.type})`).toBeGreaterThanOrEqual(1);
      }
    },
  );
});
