import dns from "node:dns/promises";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import express from "express";
import type { Request, Response } from "express";
import { GoogleGenAI, Type } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "web");
const WEB_DIST = path.resolve(WEB_ROOT, "dist");
const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === "production";

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
  "audio/flac",
  "audio/x-flac",
  "audio/m4a",
  "audio/x-m4a",
]);

const MAX_REMOTE_AUDIO_BYTES = 15 * 1024 * 1024;
const MAX_ANALYZE_BASE64_LEN = 12 * 1024 * 1024;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a !== undefined && a >= 224) return true;
  return false;
}

function isPrivateIp(address: string): boolean {
  const cleaned = address.trim().toLowerCase();
  const family = net.isIP(cleaned);
  if (family === 4) return isPrivateIpv4(cleaned);
  if (family === 6) {
    if (cleaned === "::1" || cleaned === "::") return true;
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true;
    if (cleaned.startsWith("fe8") || cleaned.startsWith("fe9") || cleaned.startsWith("fea") || cleaned.startsWith("feb")) {
      return true;
    }
    if (cleaned.startsWith("::ffff:")) {
      const mapped = cleaned.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// audio links are supported");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Private or local network addresses are not allowed");
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) throw new Error("Private IP addresses are not allowed");
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) throw new Error("Could not resolve host");
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error("Target host resolves to a restricted network address");
    }
  }
  return parsed;
}

async function fetchPublicAudio(rawUrl: string): Promise<{ buffer: Buffer; contentType: string; finalUrl: string }> {
  let currentUrl = await assertPublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= 3; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "BEAST-Audio-Studio/1.0",
          Accept: "audio/*,application/octet-stream;q=0.9,*/*;q=0.1",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hop === 3) throw new Error("Too many redirects while fetching audio URL");
        currentUrl = await assertPublicHttpUrl(new URL(location, currentUrl).toString());
        continue;
      }
      if (!response.ok) {
        throw new Error(`Remote host returned HTTP ${response.status}`);
      }
      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_AUDIO_BYTES) {
        throw new Error("Audio file exceeds the 15 MB download limit");
      }
      const rawType = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (rawType.startsWith("text/html")) {
        throw new Error(
          "This URL points to a web page instead of a direct audio stream. Paste a direct .mp3, .wav, .ogg, or .m4a audio URL, or upload the audio file directly.",
        );
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Remote response had no audio stream");
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_REMOTE_AUDIO_BYTES) {
          await reader.cancel();
          throw new Error("Audio file exceeds the 15 MB download limit");
        }
        chunks.push(value);
      }
      const buffer = Buffer.concat(chunks, total);
      const contentType = ALLOWED_AUDIO_MIMES.has(rawType) ? rawType : "audio/mpeg";
      return { buffer, contentType, finalUrl: currentUrl.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Failed to fetch audio URL");
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|403|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: 403,
      message: "Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return {
      status: 429,
      message: "Gemini API quota exceeded. Try again shortly or switch to a billing-enabled API key in Settings > Secrets.",
    };
  }
  return { status: 500, message: msg || "Unexpected server error" };
}

const app = express();
app.use(express.json({ limit: "16mb" }));

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

app.post("/api/audio/fetch", async (req: Request, res: Response) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url) {
    res.status(400).json({ error: "Please provide a direct audio URL." });
    return;
  }
  try {
    const result = await fetchPublicAudio(url);
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("X-Audio-Source", encodeURIComponent(result.finalUrl));
    res.setHeader("Cache-Control", "no-store");
    res.send(result.buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not download audio URL";
    res.status(400).json({ error: message });
  }
});

app.post("/api/ai/generate", async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }
  const system = typeof req.body?.system === "string" ? req.body.system.slice(0, 6000) : "";
  const user = typeof req.body?.user === "string" ? req.body.user.slice(0, 8000) : "";
  const genre = typeof req.body?.genre === "string" ? req.body.genre.slice(0, 80) : "Techno / Psytrance";
  if (!user.trim()) {
    res.status(400).json({ error: "Prompt is required." });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: user,
      config: {
        systemInstruction:
          system ||
          `You are a club electronic music producer specializing in ${genre} (Peak-Time Techno, Full-On Psytrance, Dark Psy / Forest, Acid 303). Return strictly valid, musical Strudel / Walzer JavaScript pattern code in a single fenced js code block. Use only built-in WebAudio synths/noises (sbd, white, pink, sawtooth, square, triangle, sine) with rich filter envelopes (.lpf, .lpq, .hpf, .decay, .penv, .distort, .room, .delay, .fast, .slow, .gain) so every pattern runs offline with zero missing samples and sounds tight, hypnotic, and dancefloor-ready.`,
      },
    });
    const text = (response.text ?? "").trim();
    if (!text) {
      res.status(502).json({ error: "Gemini returned an empty response." });
      return;
    }
    res.json({ text, model: "gemini-4-hydrogen" });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/ai/analyze-audio", async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "audio/wav";
  const targetGenre = typeof req.body?.targetGenre === "string" ? req.body.targetGenre.slice(0, 80) : "Auto";
  const dspSummary = req.body?.dspSummary && typeof req.body.dspSummary === "object" ? req.body.dspSummary : null;
  const trackName = typeof req.body?.trackName === "string" ? req.body.trackName.slice(0, 120) : "Uploaded Audio";

  if (!audioBase64 && !dspSummary) {
    res.status(400).json({ error: "Provide an audio clip or DSP analysis payload." });
    return;
  }
  if (audioBase64.length > MAX_ANALYZE_BASE64_LEN) {
    res.status(413).json({ error: "Audio clip payload is too large for analysis." });
    return;
  }
  if (audioBase64 && !ALLOWED_AUDIO_MIMES.has(mimeType)) {
    res.status(400).json({ error: `Unsupported audio MIME type: ${mimeType}` });
    return;
  }

  const promptText = `Listen carefully to the attached audio clip ("${trackName}") and combine your musical hearing with the measured DSP analysis below.
Target style preference: ${targetGenre} (electronic club music: Techno, Psytrance, Dark Psy / Psycho, Acid Techno).
Measured DSP features: ${JSON.stringify(dspSummary ?? {})}

Your job is to extract clean, MUSICAL, dancefloor-accurate stems and MIDI (NOT noisy random notes!):
1. Identify the exact genre, BPM (60-190), musical root note (e.g. "F", "A", "G", "D#"), and scale (e.g. "phrygian", "minor", "harmonic_minor", "phrygian_dominant").
2. Transcribe 4 distinct, tightly quantized 32-step (2-bar, 16th-note grid) MIDI layers that genuinely recreate the groove and mood of the audio:
   - "kick": Driving kick drum layer (MIDI 36) matching the kick pulse.
   - "perc": Percussion / hats / snare / clap layer (MIDI 38 snare/clap, 42 closed hat, 46 open hat, 49/51 metallic ride/perc).
   - "bass": Tight rolling bassline or acid 303 pattern (MIDI 28-52, strictly locked to the detected scale! For Psytrance use clean rolling K-B-B-B 16ths; for Techno use driving hypnotic sub/acid pulses).
   - "lead": Hypnotic synth hook, acid squelch, or psytrance arp (MIDI 52-84, strictly locked to the detected scale, sparse & rhythmic with rests — never chaotic noise!).
3. Write a complete, immediately playable Walzer multi-track song script (Labels syntax: setcpm(BPM / 4); kick: ...; perc: ...; bass: ...; lead: ...; pad: ...; song({ title: "...", bars: 8 });) using ONLY built-in synths (sbd, white, pink, sawtooth, square, triangle, sine) with authentic Techno/Psytrance sound design (.lpf, .lpq, .penv, .decay, .distort, .room, .delay, .during, .intensity, .duck).
4. Also return individual playable Strudel one-liner patterns for kick, perc, bass, and lead.`;

  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
  if (audioBase64) {
    parts.push({
      inlineData: {
        mimeType,
        data: audioBase64,
      },
    });
  }
  parts.push({ text: promptText });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            genre: { type: Type.STRING },
            bpm: { type: Type.NUMBER },
            root: { type: Type.STRING },
            scale: { type: Type.STRING },
            moodSummary: { type: Type.STRING },
            walzerCode: { type: Type.STRING },
            padCodes: {
              type: Type.OBJECT,
              properties: {
                kick: { type: Type.STRING },
                perc: { type: Type.STRING },
                bass: { type: Type.STRING },
                lead: { type: Type.STRING },
              },
              required: ["kick", "perc", "bass", "lead"],
            },
            tracks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  name: { type: Type.STRING },
                  role: { type: Type.STRING },
                  channel: { type: Type.INTEGER },
                  notes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        step: { type: Type.INTEGER },
                        midi: { type: Type.INTEGER },
                        duration: { type: Type.INTEGER },
                        velocity: { type: Type.NUMBER },
                        accent: { type: Type.BOOLEAN },
                      },
                      required: ["step", "midi", "duration", "velocity"],
                    },
                  },
                },
                required: ["id", "name", "role", "channel", "notes"],
              },
            },
          },
          required: ["genre", "bpm", "root", "scale", "moodSummary", "walzerCode", "padCodes", "tracks"],
        },
      },
    });

    const raw = (response.text ?? "").trim();
    if (!raw) {
      res.status(502).json({ error: "Gemini returned an empty analysis." });
      return;
    }
    const parsed = JSON.parse(raw);
    res.json({ ...parsed, model: "gemini-4-hydrogen" });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

async function loadVite() {
  try {
    const webRequire = createRequire(path.join(WEB_ROOT, "package.json"));
    const viteEntry = webRequire.resolve("vite");
    return (await import(pathToFileURL(viteEntry).href)) as {
      createServer: (opts: Record<string, unknown>) => Promise<{ middlewares: express.RequestHandler }>;
    };
  } catch {
    return (await import("vite")) as {
      createServer: (opts: Record<string, unknown>) => Promise<{ middlewares: express.RequestHandler }>;
    };
  }
}

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await loadVite();
    const vite = await createViteServer({
      root: WEB_ROOT,
      configFile: path.resolve(WEB_ROOT, "vite.config.ts"),
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(WEB_DIST));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      res.sendFile(path.join(WEB_DIST, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[BEAST] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? "prod" : "dev"})`);
  });
}

void startServer();
