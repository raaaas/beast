/** SPEC section 6 PatternModel contract. */
export interface AiRequest {
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  stop?: string[];
}

export interface PatternModel {
  generate(req: AiRequest): AsyncIterable<string>;
  cancel(): void;
  info(): { name: string; ready: boolean };
}

export interface MockOptions {
  /** delay before the first chunk, ms */
  firstChunkDelayMs?: number;
  /** delay between chunks, ms */
  chunkDelayMs?: number;
  /** first generation returns invalid code, the retry is valid */
  badOnce?: boolean;
  /** every generation returns invalid code */
  badAlways?: boolean;
}

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

const CANNED: Record<string, string[]> = {
  drums: [
    's("sbd*4").decay(0.32).penv(38)',
    's("sbd*2, white*8").decay(0.06).hpf(5000)',
    's("sbd*4, white(3,8)").decay(0.1)',
  ],
  bass: [
    'note("c2 eb2 g1 bb1").s("sawtooth").lpf(700).decay(0.15)',
    'note("<c2 c2 eb2 g1>").s("triangle").lpf(400).decay(0.25)',
    'note("c2 bb1 g1 eb2").s("sawtooth").lpf(sine.range(300,1200).slow(4)).decay(0.12)',
  ],
  synth: [
    'note("<c4 eb4 g4>").s("sawtooth").lpf(1400).room(0.3).decay(0.3)',
    'note("c4 eb4 g4 bb4").s("square").fast(2).decay(0.08)',
    'note("<c4,eb4,g4> <bb3,d4,f4>").s("triangle").room(0.4).decay(0.4)',
  ],
};

function groupFrom(req: AiRequest): string {
  return /group[=:]\s*(\w+)/i.exec(req.user)?.[1]?.toLowerCase() ?? "synth";
}

export class MockModel implements PatternModel {
  private cancelled = false;
  private calls = 0;

  constructor(private options: MockOptions = {}) {}

  async *generate(req: AiRequest): AsyncIterable<string> {
    this.cancelled = false;
    const call = ++this.calls;
    const bad = this.options.badAlways || (this.options.badOnce && call === 1);
    const group = groupFrom(req);
    const choices = CANNED[group] ?? CANNED.synth!;
    const code = bad ? 's("bd"' : choices[(call - 1) % choices.length]!;
    const text = `Here is the replacement pattern:\n\n\`\`\`js\n${code}\n\`\`\`\n`;
    await sleep(this.options.firstChunkDelayMs ?? 0);
    for (let index = 0; index < text.length; index += 12) {
      if (this.cancelled) return;
      await sleep(this.options.chunkDelayMs ?? 0);
      if (this.cancelled) return;
      yield text.slice(index, index + 12);
    }
  }

  cancel(): void {
    this.cancelled = true;
  }

  info(): { name: string; ready: boolean } {
    return { name: this.options.badAlways ? "Mock (bad)" : "Mock", ready: true };
  }
}

export interface OpenAIConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

interface StreamChunk {
  choices?: { delta?: { content?: string } }[];
}

/** OpenAI-compatible /v1/chat/completions streaming client (fetch + SSE). */
export class OpenAICompatModel implements PatternModel {
  private controller: AbortController | null = null;

  constructor(private config: OpenAIConfig) {}

  async *generate(req: AiRequest): AsyncIterable<string> {
    this.controller = new AbortController();
    const base = this.config.baseUrl.trim().replace(/\/$/, "");
    const endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      signal: this.controller.signal,
      body: JSON.stringify({
        model: this.config.model,
        stream: true,
        max_tokens: req.maxTokens,
        temperature: req.temperature,
        ...(req.stop?.length ? { stop: req.stop } : {}),
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`OpenAI HTTP ${response.status}${body ? `: ${body.slice(0, 300)}` : ""}`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("OpenAI response has no stream body");
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") return;
          if (!data) continue;
          try {
            const parsed = JSON.parse(data) as StreamChunk;
            const text = parsed.choices?.[0]?.delta?.content;
            if (typeof text === "string" && text) yield text;
          } catch {
            // ignore keep-alive / malformed SSE frames
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  cancel(): void {
    this.controller?.abort();
  }

  info(): { name: string; ready: boolean } {
    return {
      name: this.config.model || "OpenAI-compatible",
      ready: Boolean(this.config.apiKey && this.config.model && this.config.baseUrl),
    };
  }
}

/** Server-side Gemini proxy model (API key never leaves server.ts). */
export class GeminiServerModel implements PatternModel {
  private controller: AbortController | null = null;

  async *generate(req: AiRequest): AsyncIterable<string> {
    this.controller = new AbortController();
    const res = await fetch("/api/ai/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: this.controller.signal,
      body: JSON.stringify({
        system: req.system,
        user: req.user,
        temperature: req.temperature,
        maxTokens: req.maxTokens,
      }),
    });
    if (!res.ok) {
      let msg = `Gemini server HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { error?: string };
        if (err.error) msg = err.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(msg);
    }
    const data = (await res.json()) as { text?: string };
    const text = data.text ?? "";
    if (!text) throw new Error("Gemini returned an empty response.");
    yield text;
  }

  cancel(): void {
    this.controller?.abort();
  }

  info(): { name: string; ready: boolean } {
    return { name: "Gemini Server (gemini-4-hydrogen)", ready: true };
  }
}
