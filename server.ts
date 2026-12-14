import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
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

const TRACK_CACHE_DIR = path.join(os.tmpdir(), "beast-lyria-tracks");
const TRACK_MANIFEST_PATH = path.join(TRACK_CACHE_DIR, "manifest.json");
const ALLOWED_LYRIA_MODELS = new Set(["lyria-3-clip-preview", "lyria-3-pro-preview"]);
const MAX_CACHED_TRACKS = 24;

interface CachedMusicTrack {
  id: string;
  title: string;
  prompt: string;
  genre: string;
  bpm: number | null;
  model: "lyria-3-clip-preview" | "lyria-3-pro-preview";
  instrumental: boolean;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  lyrics: string;
  createdAt: number;
}

async function ensureTrackCacheDir(): Promise<void> {
  await fs.mkdir(TRACK_CACHE_DIR, { recursive: true });
}

async function readTrackManifest(): Promise<CachedMusicTrack[]> {
  try {
    const raw = await fs.readFile(TRACK_MANIFEST_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedMusicTrack[]) : [];
  } catch {
    return [];
  }
}

async function writeTrackManifest(tracks: CachedMusicTrack[]): Promise<void> {
  await ensureTrackCacheDir();
  await fs.writeFile(TRACK_MANIFEST_PATH, JSON.stringify(tracks, null, 2), "utf-8");
}

function getAiClient(timeoutMs = 120_000): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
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
      message: "Gemini API key was rejected. Check your billing-enabled GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return {
      status: 429,
      message: "Gemini API quota exceeded or paid tier required. Select a billing-enabled API key in Settings > Secrets.",
    };
  }
  if (/NOT_FOUND|404/i.test(msg)) {
    return {
      status: 404,
      message: "The requested Lyria music model was not found for this API key. Ensure your billing-enabled key has Lyria access.",
    };
  }
  return { status: 500, message: msg || "Unexpected server error" };
}

const app = express();
app.use(express.json({ limit: "16mb" }));

app.get("/api/health", (_req: Request, res: Response) => {
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  res.json({
    ok: true,
    geminiConfigured: configured,
    lyriaConfigured: configured,
  });
});

app.get("/api/music/tracks", async (_req: Request, res: Response) => {
  try {
    const manifest = await readTrackManifest();
    const valid: Array<Omit<CachedMusicTrack, "fileName"> & { audioUrl: string }> = [];
    for (const item of manifest) {
      const filePath = path.join(TRACK_CACHE_DIR, path.basename(item.fileName));
      try {
        await fs.access(filePath);
        valid.push({
          id: item.id,
          title: item.title,
          prompt: item.prompt,
          genre: item.genre,
          bpm: item.bpm,
          model: item.model,
          instrumental: item.instrumental,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          lyrics: item.lyrics,
          createdAt: item.createdAt,
          audioUrl: `/api/music/tracks/${item.id}`,
        });
      } catch {
        // skip missing file
      }
    }
    res.json({ tracks: valid.sort((a, b) => b.createdAt - a.createdAt) });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

app.get("/api/music/tracks/:id", async (req: Request, res: Response) => {
  const rawId = typeof req.params.id === "string" ? req.params.id : "";
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(rawId)) {
    res.status(400).json({ error: "Invalid track id." });
    return;
  }
  try {
    const manifest = await readTrackManifest();
    const item = manifest.find((t) => t.id === rawId);
    if (!item) {
      res.status(404).json({ error: "Track not found." });
      return;
    }
    const filePath = path.join(TRACK_CACHE_DIR, path.basename(item.fileName));
    const buf = await fs.readFile(filePath);
    const total = buf.byteLength;
    const range = req.headers.range;

    res.setHeader("Content-Type", item.mimeType || "audio/mpeg");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, max-age=3600");

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(total - 1, Number.parseInt(match[2], 10)) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          const slice = buf.subarray(start, end + 1);
          res.status(206);
          res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
          res.setHeader("Content-Length", String(slice.byteLength));
          res.send(slice);
          return;
        }
      }
    }

    res.setHeader("Content-Length", String(total));
    res.send(buf);
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

app.delete("/api/music/tracks/:id", async (req: Request, res: Response) => {
  const rawId = typeof req.params.id === "string" ? req.params.id : "";
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(rawId)) {
    res.status(400).json({ error: "Invalid track id." });
    return;
  }
  try {
    const manifest = await readTrackManifest();
    const target = manifest.find((t) => t.id === rawId);
    const remaining = manifest.filter((t) => t.id !== rawId);
    if (target) {
      const filePath = path.join(TRACK_CACHE_DIR, path.basename(target.fileName));
      await fs.unlink(filePath).catch(() => {});
      await writeTrackManifest(remaining);
    }
    res.json({ ok: true });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/music/generate", async (req: Request, res: Response) => {
  const ai = getAiClient(300_000);
  if (!ai) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Add a billing-enabled GEMINI_API_KEY in Settings > Secrets.",
    });
    return;
  }

  const rawPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const composedPrompt =
    typeof req.body?.composedPrompt === "string" && req.body.composedPrompt.trim().length > 0
      ? req.body.composedPrompt.trim().slice(0, 4000)
      : rawPrompt.slice(0, 4000);
  const requestedModel = typeof req.body?.model === "string" ? req.body.model.trim() : "lyria-3-clip-preview";
  const model = ALLOWED_LYRIA_MODELS.has(requestedModel)
    ? (requestedModel as "lyria-3-clip-preview" | "lyria-3-pro-preview")
    : "lyria-3-clip-preview";
  const title =
    typeof req.body?.title === "string" && req.body.title.trim()
      ? req.body.title.trim().slice(0, 90)
      : rawPrompt.slice(0, 56) || "Studio Master Track";
  const genre = typeof req.body?.genre === "string" && req.body.genre.trim() ? req.body.genre.trim().slice(0, 60) : "Studio Music";
  const bpmRaw = typeof req.body?.bpm === "number" && Number.isFinite(req.body.bpm) ? Math.round(req.body.bpm) : null;
  const bpm = bpmRaw !== null && bpmRaw >= 50 && bpmRaw <= 200 ? bpmRaw : null;
  const instrumental = req.body?.instrumental !== false;

  if (!composedPrompt || composedPrompt.length < 6) {
    res.status(400).json({ error: "Please provide a detailed music prompt (at least 6 characters)." });
    return;
  }

  try {
    const response = await ai.models.generateContentStream({
      model,
      contents: composedPrompt,
    });

    const audioChunks: Buffer[] = [];
    let lyrics = "";
    let mimeType = "audio/mpeg";

    for await (const chunk of response) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, "base64"));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    if (audioChunks.length === 0) {
      res.status(502).json({
        error: "Lyria returned no audio stream for this prompt. Try adjusting the prompt or model and retry.",
      });
      return;
    }

    const audioBuffer = Buffer.concat(audioChunks);
    const id = `tr_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const ext = mimeType.toLowerCase().includes("wav") ? "wav" : mimeType.toLowerCase().includes("ogg") ? "ogg" : "mp3";
    const fileName = `${id}.${ext}`;

    await ensureTrackCacheDir();
    await fs.writeFile(path.join(TRACK_CACHE_DIR, fileName), audioBuffer);

    const record: CachedMusicTrack = {
      id,
      title,
      prompt: rawPrompt || composedPrompt,
      genre,
      bpm,
      model,
      instrumental,
      mimeType,
      fileName,
      sizeBytes: audioBuffer.byteLength,
      lyrics: lyrics.trim(),
      createdAt: Date.now(),
    };

    const existing = await readTrackManifest();
    const updated = [record, ...existing];
    if (updated.length > MAX_CACHED_TRACKS) {
      const removed = updated.splice(MAX_CACHED_TRACKS);
      for (const old of removed) {
        await fs.unlink(path.join(TRACK_CACHE_DIR, path.basename(old.fileName))).catch(() => {});
      }
    }
    await writeTrackManifest(updated);

    res.json({
      track: {
        id: record.id,
        title: record.title,
        prompt: record.prompt,
        genre: record.genre,
        bpm: record.bpm,
        model: record.model,
        instrumental: record.instrumental,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        durationSec: null,
        lyrics: record.lyrics,
        audioUrl: `/api/music/tracks/${record.id}`,
        createdAt: record.createdAt,
      },
    });
  } catch (err) {
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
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

const NOOP_VITE_CLIENT_JS = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`)
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
const noop = () => {};
const dataMap = new Map();
export function createHotContext(ownerPath) {
  if (!dataMap.has(ownerPath)) dataMap.set(ownerPath, {});
  return {
    get data() {
      return dataMap.get(ownerPath);
    },
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await loadVite();
    const vite = await createViteServer({
      root: WEB_ROOT,
      configFile: path.resolve(WEB_ROOT, "vite.config.ts"),
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });
    // HMR is disabled in this environment; intercept /@vite/client so Vite 8 never opens a failing WebSocket to port 24678.
    app.get("/@vite/client", (_req: Request, res: Response) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.send(NOOP_VITE_CLIENT_JS);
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
