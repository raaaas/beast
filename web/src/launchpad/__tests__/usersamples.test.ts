import { afterEach, describe, expect, it, vi } from "vitest";
import { getLaunchpadEngine } from "../engine";
import { CATEGORIES, getCategories, getLibrary, getSample, getUserSampleDefs, resolveBuffer } from "../library";

/** quacks like a 0.25s mono AudioBuffer — enough for registerUserSample/WAV encode */
function fakeBuffer(seconds = 0.25): AudioBuffer {
  const sr = 44100;
  const len = Math.round(sr * seconds);
  return {
    numberOfChannels: 1,
    length: len,
    sampleRate: sr,
    duration: seconds,
    getChannelData: () => new Float32Array(len),
  } as unknown as AudioBuffer;
}

afterEach(() => {
  const engine = getLaunchpadEngine();
  for (const def of engine.userSamples()) engine.deleteUserSample(def.id);
  vi.restoreAllMocks();
});

describe("registerUserSample / deleteUserSample", () => {
  it("registers a unique 'user' def and keeps it in the library map", () => {
    const engine = getLaunchpadEngine();
    const def = engine.registerUserSample("my sound", fakeBuffer());
    expect(def.id).toMatch(/^user-/);
    expect(def.category).toBe("user");
    expect(def.name).toBe("MY SOUND");
    expect(def.duration).toBeCloseTo(0.25, 3);
    expect(getSample(def.id)).toBe(def);
    expect(resolveBuffer(def)).not.toBeNull();
    expect(getLibrary().some((d) => d.id === def.id)).toBe(true);
    expect(engine.userSamples().map((d) => d.id)).toContain(def.id);
    expect(engine.userSamples().every((d) => d.category === "user")).toBe(true);
  });

  it("generates a unique id per registration", () => {
    const engine = getLaunchpadEngine();
    const a = engine.registerUserSample("A", fakeBuffer());
    const b = engine.registerUserSample("B", fakeBuffer());
    expect(a.id).not.toBe(b.id);
  });

  it("deleteUserSample removes def + buffer from the library map", () => {
    const engine = getLaunchpadEngine();
    const def = engine.registerUserSample("gone soon", fakeBuffer());
    expect(getSample(def.id)).toBeDefined();
    engine.deleteUserSample(def.id);
    expect(getSample(def.id)).toBeUndefined();
    expect(resolveBuffer(def)).toBeNull();
    expect(getLibrary().some((d) => d.id === def.id)).toBe(false);
    expect(engine.userSamples().some((d) => d.id === def.id)).toBe(false);
  });

  it("swallows persistence failures (no indexedDB in jsdom) without throwing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const engine = getLaunchpadEngine();
    expect(() => engine.registerUserSample("no idb", fakeBuffer())).not.toThrow();
    await Promise.resolve();
  });
});

describe("user category visibility", () => {
  it("hides MY SOUNDS until a user sample exists, then shows it", () => {
    const engine = getLaunchpadEngine();
    expect(CATEGORIES.some((c) => c.id === "user")).toBe(false);
    expect(getCategories().some((c) => c.id === "user")).toBe(false);
    const def = engine.registerUserSample("hidden cat", fakeBuffer());
    const cats = getCategories();
    expect(cats.some((c) => c.id === "user" && c.label === "MY SOUNDS")).toBe(true);
    expect(getUserSampleDefs().map((d) => d.id)).toContain(def.id);
  });
});
