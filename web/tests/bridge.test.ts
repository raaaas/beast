import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockModel } from "../src/ai/model";
import {
  createNativeBridge,
  isNativeBridgeAvailable,
  type NativeMessage,
} from "../src/bridge/native";
import { NativeModel } from "../src/bridge/nativeModel";
import { createPreferredModel } from "../src/bridge/fallback";
import { createModel } from "../src/ui/ai/modelSettings";

let posted: NativeMessage[] = [];

beforeEach(() => {
  posted = [];
  window.webkit = {
    messageHandlers: {
      beast: { postMessage: (message: unknown) => posted.push(message as NativeMessage) },
    },
  };
});

afterEach(() => {
  delete window.webkit;
  delete window.__beast;
  vi.restoreAllMocks();
});

function last(type: string): NativeMessage {
  const message = [...posted].reverse().find((item) => item.type === type);
  if (!message) throw new Error(`no ${type} message`);
  return message;
}

describe("native bridge", () => {
  it("detects the bridge and resolves request/response ids", async () => {
    expect(isNativeBridgeAvailable()).toBe(true);
    const bridge = createNativeBridge();
    const pending = bridge.request("fs.list", { dir: "packs" });
    const request = last("fs.list");
    expect(typeof request.id).toBe("number");
    window.__beast?.emit({ type: "response", id: request.id, result: ["a.beastpack"] });
    await expect(pending).resolves.toEqual(["a.beastpack"]);
  });

  it("streams tokens and completes on llm.done", async () => {
    const bridge = createNativeBridge();
    const stream = bridge.generate({ system: "s", user: "u", maxTokens: 10, temperature: 0.2 });
    const iterator = stream[Symbol.asyncIterator]();
    const first = iterator.next();
    const generate = last("llm.generate");
    window.__beast?.emit({ type: "llm.token", id: generate.id, text: "a" });
    expect((await first).value).toBe("a");
    const second = iterator.next();
    window.__beast?.emit({ type: "llm.token", id: generate.id, text: "b" });
    expect((await second).value).toBe("b");
    const done = iterator.next();
    window.__beast?.emit({ type: "llm.done", id: generate.id });
    expect((await done).done).toBe(true);
  });

  it("rejects a request on llm.error", async () => {
    const bridge = createNativeBridge();
    const pending = bridge.loadModel("model");
    const request = last("llm.load");
    window.__beast?.emit({ type: "llm.error", id: request.id, message: "no weights" });
    await expect(pending).rejects.toThrow("no weights");
  });

  it("resolves pack.imported by request id", async () => {
    const bridge = createNativeBridge();
    const pending = bridge.importPack();
    const request = last("pack.import");
    window.__beast?.emit({ type: "pack.imported", id: request.id, packId: "demo-1" });
    await expect(pending).resolves.toMatchObject({ packId: "demo-1" });
  });
});

describe("NativeModel", () => {
  it("loads first, streams tokens and cancels with the active id", async () => {
    const bridge = createNativeBridge();
    const model = new NativeModel(bridge, "LiquidAI/LFM3-1.7B-MLX-4bit");
    const output: string[] = [];
    const running = (async () => {
      for await (const token of model.generate({
        system: "s", user: "u", maxTokens: 12, temperature: 0.4,
      })) {
        output.push(token);
      }
    })();
    await vi.waitFor(() => expect(posted.some((m) => m.type === "llm.load")).toBe(true));
    const load = last("llm.load");
    window.__beast?.emit({ type: "llm.ready", id: load.id });
    await vi.waitFor(() => expect(posted.some((m) => m.type === "llm.generate")).toBe(true));
    const generate = last("llm.generate");
    window.__beast?.emit({ type: "llm.token", id: generate.id, text: "ok" });
    await vi.waitFor(() => expect(output).toEqual(["ok"]));
    model.cancel();
    const cancel = last("llm.cancel");
    expect(cancel.targetId).toBe(generate.id);
    await running;
    expect(model.info().ready).toBe(true);
  });
});

describe("web fallback", () => {
  it("uses MockModel when no native bridge exists", () => {
    delete window.webkit;
    expect(isNativeBridgeAvailable()).toBe(false);
    expect(createPreferredModel()).toBeInstanceOf(MockModel);
    expect(createModel({ provider: "native", baseUrl: "", model: "", apiKey: "" })).toBeInstanceOf(
      MockModel,
    );
  });

  it("selects NativeModel only when the bridge exists", () => {
    expect(
      createModel({ provider: "native", baseUrl: "", model: "", apiKey: "" }),
    ).toBeInstanceOf(NativeModel);
  });
});
