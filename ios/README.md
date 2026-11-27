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

## Build with GitHub Actions (no Mac)

The repository includes `.github/workflows/ios-build.yml`. It runs on
`macos-latest`, selects the newest installed stable Xcode, checks that Swift is
at least 6.2 (warns below 6.3 because `mlx-swift` 0.33.0 declares 6.3), builds
Release for `iphoneos` with code signing disabled, and uploads an unsigned IPA.

1. Push this branch and open **Actions → iOS unsigned build → Run workflow**.
   The workflow also runs on pushes to `main`/`master` touching `web/**` or
   `ios/**`.
2. Wait for the job. Download artifact **`beast-unsigned-ipa`**. The IPA is
   `Beast-unsigned.ipa` inside the artifact ZIP. If it fails, download
   **`beast-build-logs`** and read the step summary tail; it names the failing
   Xcode/Swift/package step.
3. Sideload with a **free Apple ID** (the app is unsigned; the tool re-signs
   it, and free provisioning expires after **7 days**):
   - **Windows + Sideloadly:** install iTunes and **Apple Devices** from
     apple.com first (the Microsoft Store-only install often lacks the Apple
     Mobile Device Support driver Sideloadly needs). Connect/trust the iPad,
     drag `Beast-unsigned.ipa` into Sideloadly, enter the Apple ID, start.
   - **iOS + AltStore/esign:** install AltServer on a computer on the same
     network, install AltStore on the iPad, sign in, open **My Apps** and use
     the **+** button to install the IPA. eSign works with a signing
     certificate/profile if you have one.
4. On first launch, connect to Wi-Fi and select **NATIVE** to download the
   cached model. After that, Airplane Mode works.

### Sideload entitlement caveat

The app source includes `BeastApp.entitlements` with
`com.apple.developer.kernel.increased-memory-limit`. The unsigned CI build does
not embed a provisioning profile; the sideload tool re-signs it. A free Apple ID
profile may **not** grant the increased-memory entitlement, and some re-sign
tools drop entitlements. If the model load OOMs after sideload:

1. Inspect the installed app's entitlements if your tool exposes them (on a Mac:
   `codesign -d --entitlements :- Payload/BeastApp.app` before installing).
2. If the tool has an entitlements/advanced option, point it at
   `BeastApp.entitlements`; if it cannot, use the smaller
   `mlx-community/LFM2.5-1.2B-Instruct-4bit` fallback in the AI model field.
3. A paid developer profile that includes the entitlement is the reliable fix.

This entitlement behavior is **UNVERIFIED** until the owner sideloads and tests
the model. Do not confuse Info.plist keys with code-signing entitlements; the
capability is granted by the profile at re-sign time.

### Expected Actions evidence

A good run shows the selected Xcode and a line like
`Parsed Swift version: 6.3.x` (or a warning if 6.2), then
`** BUILD SUCCEEDED **`, an IPA size, and the artifact name. Paste the run URL,
Xcode/Swift versions, xcodebuild tail, IPA size and sideload result back into
the report. **The workflow is not executed in the Linux agent environment**;
the first real evidence is this owner run.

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
