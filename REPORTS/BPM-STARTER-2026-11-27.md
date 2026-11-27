# REPORT BPM + STARTER PACK

Agent/model: DeepSeek V4.1 Flash (BEAST coding agent)
Milestone: BPM controls + starter import   Status: DONE

## Acceptance checks

- [x] Tap tempo records timestamps and uses the **median of the last four gaps (max 5 taps)**, not an average. A gap greater than 2.5 s starts a new phrase; fewer than two gaps does not update. Clamped to 60–200 with one decimal.
- [x] Live feedback: every tap with at least two gaps calls `onBpm` -> `studio.setBpm` -> `updateBpm` + `engine.setBpm`; the engine applies `repl.setCps(bpm / 240)`.
- [x] Deterministic tap test: gaps 500, 470, 470, 470 ms produce median 470 ms -> **127.7 BPM**; long 3 s gap resets the phrase; 100 ms gaps clamp to 200.
- [x] Manual BPM: the big number is now an **Edit BPM** button; clicking opens an inline numeric input (28px display, `step=0.1`, min 60, max 200). Enter/blur commits; Escape cancels; invalid input restores the old value and does not call the engine.
- [x] Manual test: type `145.5` -> project BPM and `engine.setBpm(145.5)`; old `132` restored for `999`.
- [x] Starter pack: **STARTER PACK** button (Lime, shown only when no pack is imported) fetches `${import.meta.env.BASE_URL}packs/starter.beastpack.zip` relative to the current origin, then reuses the same `readPackZip`/IndexedDB/pad-generation path as the file picker.
- [x] Offline-safe: Vite copies `web/public/packs/starter.beastpack.zip` into `dist/packs/`; production build check confirms it is present.
- [x] Fetch failure: toast `STARTER PACK FAILED — SEE CONSOLE` + `console.error`, and the error text is shown in the Library.
- [x] Starter test reads the real ZIP from disk, mocks `fetch`, imports `BEAST Starter`, generates pads, and asserts sample names are present.
- [x] `npm run typecheck` 0, **27 files / 130 tests passed**, lint 0, build 0.
- [x] Headless Chromium production run: scripted tap timestamps -> `127.7 BPM`; manual `145.5`; STARTER PACK imported; generated pad clicked and playing = 1; no console errors or failed requests.

### Command tails

`npm run typecheck`
```
> beast-web@0.1.0 typecheck
> tsc --noEmit

```

`npm test`
```
 Test Files  27 passed (27)
      Tests  130 passed (130)
   Start at  00:06:54
   Duration  13.32s (environment 56%, tests 31%, import 6%, transform 5%, worker 1%)
```

`npm run lint`
```
> beast-web@0.1.0 lint
> eslint src tests

```

`npm run build`
```
dist/assets/index-5uxPCvyt.css   55.63 kB │ gzip:  21.00 kB
dist/assets/index-BqCkdiEc.js   812.82 kB │ gzip: 263.16 kB
(!) Some chunks are larger than 500 kB after minification.
✓ built in 790ms
```

Headless Chromium production run:
```
{
  "tappedBpm": "127.7\nBPM\n5",
  "manualBpm": "145.5\nBPM",
  "starterButtonGone": 0,
  "importedPadCount": 1,
  "playing": 1,
  "errors": [],
  "failedRequests": []
}
```

## What I built (max 10 lines)

- Replaced average tap-tempo with median-of-last-four-gaps, phrase reset >2.5 s, minimum two gaps.
- Added one-decimal 60–200 clamp to project and engine BPM paths.
- Added inline BPM input with Enter/blur commit, Escape cancel and invalid-value restore.
- Added deterministic tap-tempo tests and manual-entry tests.
- Added a Lime STARTER PACK button shown only with an empty Library.
- Reused the file-picker import path through one `importBytes` helper.
- Made sample object URLs outlive the Library screen so generated pads can play on PLAY.
- Added real-ZIP starter import and fetch-failure tests.
- Verified a production Chromium run end to end.

## Files changed (paths only)

- `web/src/ui/play/TransportBar.tsx`, `web/src/ui/library/LibraryScreen.tsx`
- `web/src/state/projectActions.ts`, `web/src/engine/quantize.ts` (one-decimal BPM clamp only)
- `web/tests/transportBar.test.tsx`, `web/tests/starterPack.test.tsx`
- `web/tests/PlayScreen.test.tsx`, `web/tests/autosave.test.tsx`, `web/tests/quantize.test.ts`
- `REPORTS/BPM-STARTER-2026-11-27.md`

## Versions used

- Node 24.0.1, npm 11.3.0, Vite 8.4.0, Preact 10.29.8, TypeScript 5.9.3, Vitest 5.1.2, `@strudel/web` 1.3.0. No new dependencies.

## Verified APIs (name -> doc URL or source path)

- Vite `import.meta.env.BASE_URL` is the configured base path, with a trailing slash: `web/node_modules/vite/types/importMeta.d.ts` line 15; Vite env docs https://vite.dev/guide/env-and-mode#built-in-constants.
- Vite copies `public/` to the root of `dist/` unchanged: https://vite.dev/guide/assets#the-public-directory. Verified locally: `web/dist/packs/starter.beastpack.zip` exists after build.
- `fetch()` + `Response.arrayBuffer()`: MDN Fetch API; used by `importStarter`.
- Strudel tempo: `repl.setCps` -> `Cyclist.setCps` (`web/node_modules/@strudel/core/repl.mjs` lines 117–119, `cyclist.mjs` lines 129–136); engine call path is `web/src/engine/engine.ts` `setBpm` (`clampBpm` + `repl.setCps(bpm/240)`).
- Existing activity/pad import path: `web/src/lib/pack.ts` `readPackZip`; `LibraryScreen.importBytes` is now shared by file picker and starter fetch.

## What went wrong

- `clampBpm` rounded every BPM to an integer, so manual `145.5` would have become `146` in the engine. Changed the project and engine clamp to one decimal, 60–200. This is the only engine-adjacent edit; `setBpm` still owns `repl.setCps`.
- The existing tap tempo used an average and admitted gaps up to 2.2 s. Replaced with median and a 2.5 s phrase reset.
- The starter-pack E2E initially failed to play with `net::ERR_FILE_NOT_FOUND` on a `blob:` URL: the Library cleanup revoked sample URLs on unmount, while the generated pads live on PLAY. The URL map is now module-level and releases only on remove/regenerate; E2E then played the imported pad with zero console errors.
- The old two-click tempo check was not precise enough; added a direct `TransportBar` test with deterministic `performance.now` values and exact 127.7 expectation.
- Existing autosave tests queried the big number as “Set tempo by tapping”; updated their accessible-name query to “Edit BPM” after the deliberate interaction change.

## Assumptions I made

- Tap tempo updates only once two gaps exist, as requested; every subsequent tap updates the BPM.
- Long gaps reset the phrase rather than being filtered and averaged with old taps.
- Manual entry invalid values (outside 60–200 or non-numeric) are ignored, restoring the old display, rather than clamped.
- Inline input was chosen over always-visible +/- steppers; the input has `step=0.1` and min/max constraints.
- STARTER PACK is hidden whenever any pack exists, not only when the starter itself is present.
- Sample object URLs survive screen navigation intentionally; they are released when the pack is removed or regenerated, and by the browser on page unload.

## Questions / decisions needed from the owner

1. Should an out-of-range manual BPM clamp to 60/200 or be ignored? Current behavior ignores it and restores the old value.
2. Should the big number enter edit mode on a single tap, or require a long-press/second tap? Current behavior is single tap.
3. If a stale imported pack exists but the user wants the starter pack, should there be a “reload starter” action despite the empty-library condition?

## Suggested next step

Sideload the next CI IPA and check tap tempo/manual BPM on the iPad with the real touch timing, then confirm the starter pack plays from the bundled resource with Airplane Mode on. The web production run already proves the fetch path and playback.
