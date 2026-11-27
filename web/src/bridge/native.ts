/**
 * Typed JS side of the SPEC §7 native bridge.
 *
 * JS -> Swift: window.webkit.messageHandlers.beast.postMessage({id,type,...})
 * Swift -> JS: window.__beast.emit({type,id,...}) via evaluateJavaScript.
 * The browser path never touches this module unless a native bridge exists.
 */

export interface NativeMessage {
  type: string;
  id?: number;
  [key: string]: unknown;
}

interface WebkitHandler {
  postMessage(message: unknown): void;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { beast?: WebkitHandler } };
    __beast?: { emit(message: unknown): void };
  }
}

export function isNativeBridgeAvailable(): boolean {
  return Boolean(
    typeof window !== "undefined" && window.webkit?.messageHandlers?.beast?.postMessage,
  );
}

type Listener = (message: NativeMessage) => void;

export class NativeBridge {
  private nextId = 1;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private listeners = new Map<string, Set<Listener>>();

  constructor() {
    if (typeof window !== "undefined" && isNativeBridgeAvailable()) {
      window.__beast = { emit: (message) => this.handle(message) };
    }
  }

  available(): boolean {
    return isNativeBridgeAvailable();
  }

  on(type: string, listener: Listener): () => void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
    return () => set.delete(listener);
  }

  private emit(type: string, message: NativeMessage): void {
    for (const listener of this.listeners.get(type) ?? []) listener(message);
  }

  private handle(value: unknown): void {
    if (typeof value !== "object" || value === null) return;
    const message = value as NativeMessage;
    if (typeof message.type !== "string") return;
    if (typeof message.id === "number") {
      const pending = this.pending.get(message.id);
      if (pending) {
        this.pending.delete(message.id);
        if (message.type === "llm.error" || message.type === "error") {
          pending.reject(new Error(String(message.message ?? "native error")));
        } else {
          pending.resolve(message.result ?? message);
        }
      }
    }
    this.emit(message.type, message);
    this.emit("*", message);
  }

  private post(message: NativeMessage): void {
    const handler = window.webkit?.messageHandlers?.beast;
    if (!handler) throw new Error("native bridge is not available");
    handler.postMessage(message);
  }

  request(type: string, payload: Record<string, unknown> = {}): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.post({ id, type, ...payload });
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  loadModel(model: string): Promise<unknown> {
    return this.request("llm.load", { model });
  }

  cancel(id: number): void {
    this.post({ id: this.nextId++, type: "llm.cancel", targetId: id });
    this.emit("llm.cancelled", { type: "llm.cancelled", id });
  }

  async *generate(
    request: {
      system: string;
      user: string;
      maxTokens: number;
      temperature: number;
      stop?: string[];
    },
    onId?: (id: number) => void,
  ): AsyncIterable<string> {
    const id = this.nextId++;
    onId?.(id);
    const buffer: string[] = [];
    let done = false;
    let error: Error | null = null;
    let wake: (() => void) | null = null;
    const notify = () => {
      const resume = wake;
      wake = null;
      resume?.();
    };
    const offToken = this.on("llm.token", (message) => {
      if (message.id !== id) return;
      if (typeof message.text === "string") buffer.push(message.text);
      notify();
    });
    const offDone = this.on("llm.done", (message) => {
      if (message.id !== id) return;
      done = true;
      notify();
    });
    const offError = this.on("llm.error", (message) => {
      if (message.id !== id) return;
      error = new Error(String(message.message ?? "generation failed"));
      notify();
    });
    const offCancel = this.on("llm.cancelled", (message) => {
      if (message.id !== id) return;
      done = true;
      notify();
    });
    try {
      this.post({ id, type: "llm.generate", ...request });
      while (true) {
        if (error) throw error;
        if (buffer.length) {
          yield buffer.shift() as string;
          continue;
        }
        if (done) return;
        await new Promise<void>((resolve) => { wake = resolve; });
      }
    } finally {
      offToken();
      offDone();
      offError();
      offCancel();
      if (!done) this.cancel(id);
    }
  }

  importPack(): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        offImported();
        offError();
      };
      const offImported = this.on("pack.imported", (message) => {
        if (message.id !== id) return;
        cleanup();
        resolve(message);
      });
      const offError = this.on("pack.error", (message) => {
        if (message.id !== id) return;
        cleanup();
        reject(new Error(String(message.message ?? "pack import failed")));
      });
      try {
        this.post({ id, type: "pack.import" });
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  list(dir: "packs" | "samples"): Promise<unknown> {
    return this.request("fs.list", { dir });
  }

  audioRoute(): Promise<unknown> {
    return this.request("audio.route");
  }

  recStart(): Promise<unknown> {
    return this.request("rec.start");
  }

  recStop(): Promise<unknown> {
    return this.request("rec.stop");
  }
}

let singleton: NativeBridge | null = null;

export function getNativeBridge(): NativeBridge {
  singleton ??= new NativeBridge();
  return singleton;
}

/** Test hook; production uses the singleton above. */
export function createNativeBridge(): NativeBridge {
  return new NativeBridge();
}
