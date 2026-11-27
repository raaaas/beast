import { afterEach, describe, expect, it, vi } from "vitest";
import { MockModel, OpenAICompatModel } from "../src/ai/model";
import { extractCodeBlock } from "../src/ai/prompt";

const REQ = {
  system: "group: bass",
  user: "group: bass\nInstruction: darker",
  maxTokens: 100,
  temperature: 0.7,
};

async function collect(model: { generate: (req: typeof REQ) => AsyncIterable<string> }) {
  const chunks: string[] = [];
  for await (const chunk of model.generate(REQ)) chunks.push(chunk);
  return chunks;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MockModel", () => {
  it("streams the fenced replacement in multiple chunks", async () => {
    const model = new MockModel({ chunkDelayMs: 0 });
    const chunks = await collect(model);
    expect(chunks.length).toBeGreaterThan(1);
    const text = chunks.join("");
    expect(extractCodeBlock(text)).toContain("note(");
    expect(model.info()).toEqual({ name: "Mock", ready: true });
  });

  it("can inject a bad first generation for retry tests", async () => {
    const model = new MockModel({ badOnce: true });
    const first = extractCodeBlock((await collect(model)).join(""));
    const second = extractCodeBlock((await collect(model)).join(""));
    expect(first).toBe('s("bd"');
    expect(second).not.toBe(first);
  });

  it("cancel stops the stream", async () => {
    const model = new MockModel({ firstChunkDelayMs: 20, chunkDelayMs: 20 });
    const iterator = model.generate(REQ)[Symbol.asyncIterator]();
    const first = await iterator.next();
    expect(first.done).toBe(false);
    model.cancel();
    const next = await iterator.next();
    expect(next.done).toBe(true);
  });
});

describe("OpenAICompatModel SSE", () => {
  it("parses split SSE frames and streams delta content", async () => {
    const encoder = new TextEncoder();
    const payload =
      'data: {"choices":[{"delta":{"content":"note("}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"\\"c2\\")"}}]}\n\n' +
      "data: [DONE]\n\n";
    const frames = [payload.slice(0, 9), payload.slice(9, 27), payload.slice(27)];
    const fetchMock = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const frame of frames) controller.enqueue(encoder.encode(frame));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const model = new OpenAICompatModel({
      baseUrl: "http://localhost:9999/v1",
      model: "test-model",
      apiKey: "secret-key",
    });
    const chunks = await collect(model);
    expect(chunks.join("")).toBe('note("c2")');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:9999/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
    expect(String(init.body)).toContain('"stream":true');
    expect(model.info()).toEqual({ name: "test-model", ready: true });
  });

  it("reports not ready without a key", () => {
    const model = new OpenAICompatModel({ baseUrl: "http://x/v1", model: "m", apiKey: "" });
    expect(model.info().ready).toBe(false);
  });
});

describe("fenced block extraction", () => {
  it("extracts around prose and ignores the language tag", () => {
    expect(extractCodeBlock('Sure!\n```js\ns("sbd")\n```\nDone')).toBe('s("sbd")');
  });

  it("returns null without a block", () => {
    expect(extractCodeBlock("no code here")).toBeNull();
  });
});
