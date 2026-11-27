# BEAST: build spec for coding agents

Working title: BEAST. An iPad live-coding DJ console. Launchpad-style pads, each pad is either Strudel code or a sample/stem. An on-device small LLM edits pad code live, quantized to the beat. A separate GPU server (MCP) analyzes songs ahead of time and produces "track packs" that the iPad imports.

Read this whole file, DESIGN.md, MCP.md, and the Stitch exports in `design/` before writing code. Work on ONE milestone per session.

---

## 1. Principles

1. **Music never stops.** Any failure (model slow, bad code, server offline) must leave the current loop playing. Always a fallback.
2. **Offline at the party.** No network needed at runtime. No CDN. All assets bundled or stored on the device.
3. **UI is web tech** (TypeScript), hosted inside a thin native iOS shell. This keeps UI work in the languages you know best and lets Stitch HTML be reused.
4. **Everything behind interfaces** (Engine, PatternModel, Bridge) so each part can be mocked and tested alone.
5. **Small, boring code.** Files under 300 lines. No clever abstractions. Strict TypeScript.
6. **Never invent an API.** If you use Strudel, MLX Swift, WKWebView, MCP SDK or any library, read its real docs or its source in `node_modules` / package checkouts first. If unsure, stop and ask in the report.

## 2. Architecture

```
iPad (offline capable)
+---------------------------------------------------------------+
| beast-ios (Swift, thin shell)                                 |
|  - WKWebView + custom scheme beast://                         |
|  - MLX Swift LLM runner (LFM3-1.7B 4-bit, fallback LFM2.5)    |
|  - File import (packs), audio session, recorder               |
|        ^ JS <-> Swift bridge (postMessage)                    |
|        v                                                      |
|  beast-web (TypeScript, Vite, Preact)  <- the actual app      |
|   UI tabs | Project state | Engine (Strudel) | AI controller  |
+---------------------------------------------------------------+
        ^ pack files (zip) via Files/AirDrop, or HTTP when online
        |
Home / GPU box / Kaggle
+---------------------------------------------------------------+
| beast-mcp (Python MCP server): analysis, stems, transcription |
| beast-train (notebooks): data factory + LoRA training         |
+---------------------------------------------------------------+
```

Fallback if there is no Mac/Xcode: ship `beast-web` as a PWA (home screen app) and swap the Bridge's LLM for a WebGPU/WASM runtime. Only `bridge/` changes. Decide this at the end of M1.

## 3. Repo layout

```
beast/
  design/               Stitch exports (html + png), DESIGN.md
  web/                  beast-web (Vite + TS + Preact + Tailwind)
    src/engine/         strudel wrapper, program composer, validator
    src/state/          project store, scenes, channels, persistence
    src/ui/             screens: play, code, library, mixer, ai, set
    src/ai/             PatternModel interface, mock, openai-compat, native, controller
    src/bridge/         native bridge client + web fallback
    src/lib/            pack import, BEAST-GRID parser
    tests/
  ios/                  beast-ios (Xcode project, SwiftUI shell)
  mcp/                  beast-mcp (Python)
  train/                data factory + notebooks
  REPORTS/              one report per session (see section 9)
```

## 4. Data model (web/src/state/types.ts)

```ts
export type Group = "drums" | "bass" | "synth" | "sample" | "fx" | "ai";
export type PadMode = "loop" | "oneshot" | "toggle" | "hold";
export type Quantize = "cycle" | "half" | "beat" | "now";

export interface Pad {
  id: string;
  col: number;            // 0..7  (column = group lane)
  row: number;            // 0..5
  label: string;          // max 10 chars
  group: Group;
  kind: "code" | "sample" | "stem";
  code: string;           // ONE Strudel pattern expression. No "$:" prefix, no semicolons.
  mode: PadMode;
  quantize: Quantize;
  locked: boolean;        // AI may not change it
  aiTouched: boolean;
  sampleRef?: string;     // pack/sample id when kind is sample or stem
  source: "visual" | "code";   // who owns the truth: the visual model or the code text
  visual?: VisualModel;        // present when source is "visual" (see M2b)
  visualHash?: string;         // hash of the code that toCode() last generated
}

export interface Scene { id: string; name: string; row: number; }   // row launches that row

export interface Channel {   // one per column
  col: number; gain: number; pan: number; lpf: number; muted: boolean; solo: boolean; aiAllowed: boolean;
}

export interface Master { bpm: number; volume: number; filter: number; reverb: number; }

export interface Project {
  version: 1;
  pads: Pad[]; scenes: Scene[]; channels: Channel[]; master: Master;
  masterCode: string;      // optional global Strudel code
  safeLoopPadId: string | null;
}
```

Rules: a column plays at most one pad at a time in "exclusive" columns (default), stack mode is a later option.

## 5. Engine contract (web/src/engine/engine.ts)

```ts
export interface Ev { start: number; end: number; value: unknown }
export interface Engine {
  init(): Promise<void>;                         // MUST be called from a user gesture (iOS audio rule)
  setBpm(bpm: number): void;                     // cps = bpm / 60 / 4
  apply(program: string, at: Quantize): Promise<void>;   // replaces the running program at the quantize point
  hush(): void;
  validate(code: string): Promise<{ ok: boolean; error?: string; eventsPerCycle?: number; preview?: Ev[] }>;
  onCycle(cb: (cycle: number, pos: number) => void): () => void;
  loadSamples(map: Record<string, string[]> | string): Promise<void>;
}
```

Program composer (pure function, unit tested): given the Project and the set of active pad ids, produce one Strudel program string. Each active pad becomes one line `$: (<pad.code>)` followed by channel modifiers (gain, pan, lpf) and master modifiers. Muted channels produce nothing. Solo overrides mute. The coder MUST check in the Strudel docs how `gain`, `postgain`, `all()` and multiple `$:` blocks behave and write a test that proves the channel gain actually changes output.

Validator: evaluates the code in a sandboxed dry run, queries 2 cycles, returns event count and a preview. Valid means: parses, evaluates without exception, returns at least one event or is intentionally silent (`silence`). Timeout 300 ms.

Strudel in the shell: bundle Strudel's packages with Vite (no CDN). Serve over the custom scheme, not `file://`, so that fetching samples works. Use the official embedding path from the Strudel docs; verify the real package names and init calls.

## 6. AI contract (web/src/ai)

```ts
export interface PatternModel {
  generate(req: { system: string; user: string; maxTokens: number; temperature: number; stop?: string[] }): AsyncIterable<string>;
  cancel(): void;
  info(): { name: string; ready: boolean };
}
```

Implementations: `MockModel` (returns canned valid Strudel, used for all UI work), `OpenAICompatModel` (any /v1/chat/completions endpoint, for testing with big models during development), `NativeModel` (goes through the Bridge to MLX).

Edit protocol (small models do this far better than JSON): input is the current pad code plus one instruction plus tiny context (bpm, key, group). Output is ONLY the full replacement code in one fenced block. The controller extracts the block, runs `engine.validate`, and on failure retries once with the error message appended. If it still fails, discard and show "AI could not change this pad". Never apply unvalidated code.

System prompt template (keep it short, small models):

```
You write Strudel live-coding patterns for techno. Reply with ONE code block containing the full new pattern and nothing else. One expression, no "$:", no comments, no semicolons. Keep the same instrument unless asked. Tempo {bpm} bpm, key {key}, group {group}.
```

Controller behavior:
- Modes: PROMPT (user text), AUTO (every N bars, uses energy + mood XY), TRANSCRIBE (grid to pads).
- Only touches pads with `locked=false` in columns where `aiAllowed=true`.
- Generates for the NEXT change point in the background; applies at the quantize point via `engine.apply`. If generation is not ready in time, skip that point. The music keeps playing.
- Max 1 pad changed per change point in AUTO mode (configurable).
- Every change is added to an undo stack (last 50) and shown as a proposal card. In AUTO mode proposals auto-accept but remain revertible.

## 7. Native bridge contract (web/src/bridge + ios/)

Messages are JSON with an `id`. JS to Swift through `window.webkit.messageHandlers.beast.postMessage(msg)`. Swift to JS through `evaluateJavaScript("window.__beast.emit(...)")`.

| JS to Swift | Purpose |
|---|---|
| `llm.load {model}` | load model, emits `llm.ready` or `llm.error` |
| `llm.generate {id, system, user, maxTokens, temperature, stop}` | streams `llm.token {id, text}` then `llm.done {id}` |
| `llm.cancel {id}` | stop generation |
| `pack.import {}` | opens the Files picker, unzips into the app's `packs/`, emits `pack.imported {packId}` |
| `fs.list {dir}` | list packs and samples |
| `audio.route {}` | returns the current output route name |
| `rec.start / rec.stop` | set recorder |

Swift responsibilities: WKWebView with `mediaTypesRequiringUserActionForPlayback = []`, `allowsInlineMediaPlayback = true`; a `WKURLSchemeHandler` for `beast://app/` (bundled web build) and `beast://data/` (packs and samples in Documents); AVAudioSession category playback with a small preferred buffer; background audio capability; the increased-memory-limit entitlement; unload the model on memory warning and report it to JS.

The web side must work with NO bridge (plain desktop browser) using `MockModel` and a web fallback for packs. This is how most development and testing happens.

## 8. Milestones

Each milestone ends with its acceptance checks passing and a report. Do not start the next one.

**M0. Scaffold.** Repo layout, Vite+TS+Preact+Tailwind, strict tsconfig, vitest, lint, `npm run typecheck`, `npm test`, `npm run build`. Design tokens from DESIGN.md as CSS variables. Accept: all three commands pass on a clean checkout.

**M1. Engine + Play screen (desktop browser).** Engine wrapper over Strudel, program composer, validator, transport bar, the 8x6 pad grid with all pad states, scene buttons, master panel, panic button (fade 1 bar, then safe loop). Pads are hardcoded demo code. Accept: tests for composer and validator; in a desktop browser, tapping pads starts/stops loops in time, queued state shows until the next quantize point, panic works; measured tap-to-sound latency is logged. Then make the PWA vs native decision and write it in the report.

**M2. Code + Mixer + Set screens.** Editor with run/revert and live validation chip, pattern preview strip, pad properties, mixer strips (gain, pan, lpf, mute, solo, meters if available), scenes, project save/load to storage (IndexedDB), JSON export/import. Accept: edit a pad's code and hear it change at the next cycle; mute/solo/gain demonstrably change the audio; project survives reload.

**M2b. Visual editors (no-code).** Lets someone who cannot code build pads with a keyboard, a step grid and knobs. Screens: see STITCH_PROMPTS.md prompts 2B and 2C and DESIGN.md section 10.

Core idea: the visual model is the source of truth for "visual" pads, and Strudel code is GENERATED from it. Do not try to parse arbitrary Strudel code back into the UI.

```ts
export type VisualModel = DrumsModel | MonoModel;   // CHORDS and SAMPLER types come later

export interface DrumsModel {
  type: "drums"; steps: 16 | 32; swing: number;               // swing 0..1
  lanes: { sample: string; bank?: string; hits: (0 | 1 | 2)[]; prob?: number[] }[];   // 0 off, 1 on, 2 accent
}

export interface MonoModel {
  type: "mono"; steps: 16 | 32;
  root: string;               // "F"
  scale: string;              // "minor", "phrygian", "harmonic minor", ...
  octave: number; transpose: number;      // transpose in semitones
  detuneCents: number; a4: 432 | 440;
  notes: { step: number; degree: number; len: number; accent?: boolean; slide?: boolean }[];  // degree = scale degree, may be negative or above 7
  synth: { wave: "sawtooth" | "square" | "triangle"; cutoff: number; resonance: number; envMod: number;
           decay: number; distort: number; gain: number;
           lfo?: { target: "cutoff"; shape: "sine" | "saw" | "square" | "random"; rate: number; depth: number } };
}
```

Rules:
1. `toCode(model): string` is a pure function with canonical formatting, one pattern expression, and a first-line comment `// beast:visual v1 <hash>` where the hash covers the rest of the code. Verify every Strudel function name against the docs before using it (scale handling, note naming, filter and resonance names, distortion, detune, how accent and slide can be expressed). If something in the UI cannot be expressed in Strudel without hacks, hide that control and say so in the report.
2. Opening a pad: if the stored hash matches the code, the visual editor is editable. If not, show "EDITED BY HAND" with KEEP CODE (pad becomes `source: "code"`, visual editor off) and BACK TO VISUAL (code is replaced by the generated code).
3. Keyboard: at least 2 octaves, multi-touch, tap to audition (play the note with the pad's synth settings immediately via a separate audition channel in the engine, never disturbing the running program), scale lock (out-of-scale keys dimmed and optionally blocked), octave arrows. REC has two modes: STEP (each key press writes the current step and advances) and LIVE (play along with the loop, notes snap to the nearest 16th). Undo for every edit.
4. Tuning controls: root, scale, octave, transpose, detune in cents, A4 reference. For A4: only if Strudel supports it cleanly; otherwise apply it as a small cents offset on all synth pads and say that in the report. Scales to include: minor, major, dorian, phrygian, harmonic minor, double harmonic (common in psytrance), locrian, chromatic.
5. Presets (each is just a VisualModel): ACID 303, ROLLING PSY (three 16th notes between every kick), SUB, REESE; drums: 4X4, OFFBEAT HATS, PSY KICK, BREAK. DICE = random model within the current scale.
6. Edits to the model re-generate code and re-apply at the pad's quantize point within 100 ms of the edit (use "now" only while the user is dragging a knob).
7. External MIDI keyboard: Web MIDI is probably not available inside an iOS web view, so plan a CoreMIDI bridge message `midi.note {note, velocity, on}` from the Swift shell. Do this in M3 or later, not in M2b.
8. AI integration (M4 and later): for visual pads the AI edits the VisualModel as a small JSON patch validated against a schema, not the code text. This is much easier for a small model and the result is always valid music. Code pads keep the code-edit protocol from section 6.

Accept: build an acid bass line from the keyboard in STEP mode and hear it; the code preview matches; changing one note or a knob updates the sound within 100 ms; hand-editing the code triggers the "EDITED BY HAND" banner; scale lock prevents out-of-scale notes; `toCode` unit tests pass; 500 random models all pass `engine.validate`.

**M3. iOS shell.** Xcode project, WKWebView, custom scheme, audio session, bundle the web build, import of a sample zip. Accept (on a real iPad): audio plays without user-gesture errors, no `file://` use, audio keeps playing with the screen dimmed, route change to USB-C audio device handled, 30 minute soak with no crash.

**M4. AI controller with Mock and OpenAI-compatible models.** AI screen, proposal cards, locks, undo stack, validator retry, quantized apply, AUTO mode with energy/mood. Accept: with the mock model, 100 consecutive AUTO changes without dropping the beat; with a remote model, invalid code is never applied; offline mode falls back cleanly.

**M5. MCP server + Library screen.** Build `mcp/` per MCP.md. Library screen: pack list, import, stems to pads, "generate pads" from `pads.json`, grid text view. Accept: MCP.md acceptance tests; a real pack imports on the iPad and its stems play in time at the project BPM.

**M6. On-device model.** MLX Swift runner behind the bridge. Start with LFM3-1.7B 4-bit; if MLX Swift support for it is not working, fall back to LFM2.5-2.6B or 1.2B and say so in the report. Accept: model loads in under 20 s; generation streams; a typical edit (about 80 tokens) is done in under 6 s; memory stays under 3 GB during a 30 minute soak with audio playing; the beat never glitches while generating.

**M7. Data factory and training (Kaggle).** In `train/`: (a) pattern generator: random but musical Strudel patterns for each group; (b) validator run in Node to keep only valid ones; (c) edit pairs: (code, instruction) to new code, built by programmatic transforms (add hats, double time, darker filter, more sparse, change scale, swap sample) plus optional synthetic instructions from a big model; (d) grid pairs: render each valid pattern's events into BEAST-GRID text (see MCP.md) and train grid to code. (e) noise augmentation for the grid pairs: real transcriptions (basic-pitch, MuScriptor, band-split drums) are imperfect, so corrupt the synthetic grids before training: randomly drop 5 to 15 percent of hits, add 2 to 5 percent ghost hits, shift a few notes by one step or an octave, merge or split some held notes. Keep the clean code as the target. Output JSONL, split train/val, LoRA training script for LFM3-1.7B (and fallback), eval script: valid-rate, playable-rate, instruction-following spot checks. Accept: val set valid-rate above 95 percent, report shows 20 random samples.

**M8. Hardening.** Soak test 2 hours, thermal check, low-memory behavior, offline test (airplane mode), crash-safe autosave, accessibility (contrast, 56 pt targets), safe loop. Accept: checklist in report.

## 9. Rules for coding agents

1. One milestone per session. Do not add features. Do not refactor unrelated code.
2. Before reporting, run `npm run typecheck && npm test && npm run build` (and the Xcode build when ios/ changed). Paste the real tail of each output (last 15 lines).
3. Never delete or weaken a test to make it pass.
4. Pin all dependency versions in lockfiles. List the exact versions you used for Strudel, Vite, Preact, MLX Swift packages, MCP SDK.
5. For every external API you used, write the doc URL or the source file path you verified it in, in the report.
6. No runtime network calls to CDNs. No analytics. No telemetry.
7. Secrets never in the repo.
8. If something does not work after 2 honest attempts, STOP and report what you tried instead of going in circles. Wasted tokens cost real money.
9. Do not paste whole files into the report. Use file paths and short diffs.

## 10. Report format (write to REPORTS/Mx-<date>.md and paste the same text back)

```
# REPORT Mx
Agent/model: <name>
Milestone: Mx   Status: DONE | PARTIAL | BLOCKED

## Acceptance checks
- [x] / [ ] each check from the milestone, with one line of evidence (command + result)

## What I built (max 10 lines)
## Files changed (paths only)
## Versions used
## Verified APIs (name -> doc URL or source path)
## What went wrong
- symptom -> exact error text (last 30 lines of the log) -> what I tried -> result
## Assumptions I made
## Questions / decisions needed from the owner
## Suggested next step
```

## 11. Known risks (read before M1)

- iOS WebAudio in WKWebView: needs a user gesture to start; may have higher latency than native. Measure in M1/M3. If bad, the escape hatch is to run only the Strudel scheduler in the web view and render audio natively; do not do this unless measurements force it.
- Memory: the iPad Air M2 has 8 GB, the app gets less. Keep the model small, samples compressed, and unload on memory warning.
- Model support: LFM3 is new. Confirm MLX Swift (or llama.cpp) can actually load it before relying on it. Keep the PatternModel interface so the model is swappable.
- Strudel license: it is AGPL v3 (and the project moved from GitHub to Codeberg in 2025; use the current official repo). Personal use is fine. If BEAST is ever distributed or sold, AGPL requires releasing the app's source under the same license, so decide this BEFORE any release. The `Engine` interface keeps a swap possible (for example to an own pattern engine on Tone.js), but the fine-tuned model writes Strudel syntax, so a swap means regenerating data and retraining. Not legal advice.
- Strudel API details change between versions. Pin the version and write tests that fail loudly if behavior changes.
- Transcribing copyrighted songs into code for private prep is fine to build; performing them in public may need licenses. Keep this in the settings screen as a notice, not as a blocker.
- Thermals: sustained GPU load throttles the iPad. Generate only on demand or at long intervals, and measure.
