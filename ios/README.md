# beast-ios — M3 shell + M6 MLX runner (source deliverable)

This directory is a **complete source deliverable, not a compiled build**. The
Linux agent environment has no Xcode, Swift toolchain, or iPad, so nothing here
was compiled or run on device. `project.yml` is the honest XcodeGen path: the
owner generates `Beast.xcodeproj` once on a Mac.

## Requirements

- macOS with an Xcode that ships the Swift 6.3 toolchain (Xcode 26.2+ at the time of writing). `mlx-swift` 0.33.0 declares `swift-tools-version: 6.3` and `mlx-swift-lm` 3.33.0 declares 6.2; iOS 17 is still the deployment target.
- [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`)
- iPad on iOS 17+, a signing team, and a Wi-Fi connection for the first model
  download (or a pre-populated Hugging Face cache)
- Node/npm for the web build

## Build and run

```bash
cd beast/web
npm ci
npm run build

cd ../ios
./scripts/fetch-web-build.sh     # copies web/dist into BeastApp/Resources/web
xcodegen generate                # creates Beast.xcodeproj from project.yml
open Beast.xcodeproj
```

Use a recent XcodeGen that understands Swift package `traits` (the spec sets
`traits: []` to disable `FoundationModelsIntegration` for an iOS 17 target). If
your XcodeGen warns about `traits`, update XcodeGen, or disable the trait on the
`MLXSwiftLM` package in Xcode. Commit the generated `Package.resolved` after the
first resolve so the owner build is pinned.

In Xcode:

1. Select the `BeastApp` target → Signing & Capabilities → set your Team and a
   unique bundle identifier (default `com.beast.console`).
2. Confirm the **Increased Memory Limit** capability is present
   (`BeastApp.entitlements`), and that **Audio, AirPlay, and Picture in Picture**
   background mode is in `Info.plist` (`UIBackgroundModes` = `audio`).
3. Choose the iPad destination and Run. The first package resolve downloads
   MLX Swift, Hugging Face and ZIP Foundation; commit `Package.resolved` after
   it succeeds.

Do not add `web/dist` to git; `scripts/fetch-web-build.sh` copies it into a
gitignored resource folder. The app loads `beast://app/index.html` through
`BeastSchemeHandler`; it never uses `file://`.

## First launch / model

The web AI panel gains a **NATIVE** provider only when the WKWebView bridge is
present. Select NATIVE and send a prompt:

- The Swift runner loads `LiquidAI/LFM3-1.7B-MLX-4bit` through
  `LLMRegistry.lfm3_1_7b_4bit`.
- The first load downloads ~1.2 GB of 4-bit weights and the tokenizer from
  Hugging Face. Keep the app foregrounded on Wi-Fi.
- `swift-huggingface` automatically reads `HF_TOKEN` / `HUGGING_FACE_HUB_TOKEN`
  or the standard Hugging Face token files. The model repo is public, so a token
  is normally not required; if the owner needs one, set it in the Xcode scheme’s
  environment, never in source.
- After the first download, the model is cached and the app works with
  Airplane Mode on. The model is not bundled.

Fallbacks, in order:

1. `LiquidAI/LFM3-1.7B-MLX-4bit` — official MLX 4-bit conversion; verified in
   `LLMRegistry.lfm3_1_7b_4bit`.
2. `LiquidAI/LFM2.5-2.6B-MLX` with `modelSubdirectory: "4bit"` — verified in
   `LLMRegistry.lfm25_2_6b_4bit`.
3. `mlx-community/LFM2.5-1.2B-Instruct-4bit` — smaller fallback.

The base `LiquidAI/LFM3-1.7B` repository is Transformers/PyTorch weights, not
MLX weights. Use the official `-MLX-4bit` repo (or convert with
`mlx_lm.convert` and point the JS `NATIVE` model id at that repo). The M7 LoRA
adapter is a Transformers adapter; converting/merging it into MLX is a separate
follow-up, not part of this source handoff.

## Bridge protocol

JS → Swift via `window.webkit.messageHandlers.beast.postMessage`; Swift → JS via
`window.__beast.emit`. Messages have an `id`:

| message | behaviour |
|---|---|
| `llm.load {model}` | downloads/loads; emits `llm.ready` or `llm.error` |
| `llm.generate {id, system, user, maxTokens, temperature, stop}` | streams `llm.token`, then `llm.done` or `llm.error` |
| `llm.cancel {id, targetId}` | cancels that generation task |
| `pack.import {}` | Files picker → unzip to `Documents/packs/<packId>` → `pack.imported` |
| `fs.list {dir}` | response with pack/sample names |
| `audio.route {}` | response with the AVAudioSession output route |
| `rec.start` / `rec.stop` | AAC recording in `Documents/recordings/` |
| `llm.unloaded` | Swift → JS on memory warning; next prompt reloads |

## Owner acceptance checklist

M3 (real iPad):

- [ ] Build and launch with the bundled web build; no `file://` in Web Inspector.
- [ ] First pad tap starts audio with no user-gesture error; tap-to-sound is
      measured in the transport chip.
- [ ] Screen dims / locks and audio keeps playing; background capability works.
- [ ] Connect a USB-C audio device; sound follows the route and the route name
      is returned by `audio.route`.
- [ ] Import a `.beastpack.zip` through Files; it appears in Library and stems
      play at the project BPM.
- [ ] 30-minute soak with no crash; then the M8 2-hour soak.

M6 (real iPad):

- [ ] Select NATIVE, send one prompt; first load completes in under 20 s after
      the model is cached (download time excluded).
- [ ] Tokens visibly stream, and a typical ~80-token edit finishes under 6 s.
- [ ] Memory stays under 3 GB during a 30-minute audio + generation soak.
- [ ] The beat never glitches while generating; PANIC still works mid-generation.
- [ ] Airplane Mode after the first download still generates.

## Verification checklist after first successful build

1. `xcodegen generate` succeeds and the app target links every package product.
2. The app launches on `beast://app/index.html`; Web Inspector shows no file URL.
3. A pad tap starts audio; the status chip shows a latency number.
4. `audio.route` returns the expected USB-C or speaker route.
5. Importing a real `.beastpack.zip` extracts `pack.json`, loops and stems.
6. NATIVE appears only in the shell, not in Safari/desktop; Mock still works in
   the browser.
7. NATIVE generates a valid Strudel pattern; a memory warning emits
   `llm.unloaded` and the next prompt reloads.
8. Background audio and the 30-minute M3 soak pass.

## Known risks

- WKWebView WebAudio still needs the first user gesture; BEAST’s first pad tap is
  that gesture. Real iPad output latency is unmeasured here.
- LFM3 is new. The MLX registry and LFM3 Swift model exist in `mlx-swift-lm`
  3.33.0, but this source was not compiled; the first owner build is the proof.
- The first model download is large and requires connectivity; it is cached
  afterwards.
- Sustained MLX generation plus Strudel audio will throttle the iPad. Generate
  on demand (or long intervals), not continuously in AUTO.
- The M7 LoRA adapter is not merged into the MLX checkpoint yet.
- Increased-memory-limit entitlement requires a provisioning profile that
  supports it.
