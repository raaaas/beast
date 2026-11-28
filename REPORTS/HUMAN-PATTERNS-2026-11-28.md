# REPORT HUMAN-PATTERNS
Agent/model: DeepSeek V4.1 Flash (BEAST coding agent)
Milestone: Human pattern collections in CODE + empty Library override   Status: DONE

## Acceptance checks

- [x] Human drum sidecar — `web/scripts/build-human-sidecar.mjs` reads `vendor/human-patterns/drum-patterns.json`, validates every row against the real Strudel bundle in jsdom, and emits `web/src/lib/humanSidecar.gen.json`. Result: **492/492 valid, 492/492 offline-safe**, 145 derived categories, every row has `eventsPerCycle`.
- [x] Songs sidecar — all **91** files in `vendor/human-patterns/songs/*.js` validated with the same harness: **70 valid, 85 offline-safe, 6 network-dependent**, 21 recorded failures with reasons. (The vendor license note says 116 songs; the actual directory contains 91 `.js` files.)
- [x] Collection selector in CODE — PATTERNS now shows **SNIPPETS 113 | DRUM PATTERNS 492 | SONGS 91** tabs. Each collection keeps search + category filtering; songs are a flat name search.
- [x] Drum categories — derived from the leading letters before the first digit (`Funk10a` → `Funk`, `AmenBrother` → `AmenBrother`); 145 categories render in the existing tree.
- [x] Status + source badges — rows keep valid/invalid/network dots, disabled states, and a PIATRA / LVM / EEFANO source badge. Attribution footer changes per collection: piatra AGPL-3.0, lvm GPL-3.0, eefano no explicit license.
- [x] Song loading — songs load as full multi-line editor text; `setDefaultVoicings(...)` is stripped at load time (and at sidecar validation time). A permanent test proves `ameliewaltz` loses the preamble and `acertainbuzz` validates through the app evaluator.
- [x] App evaluator alignment — installed the REPL globals (`setcps`, `setcpm`, `setbpm`, `all`, `hush`) and `.p` pattern registration used by `$:` songs. The validator collects every registered pattern, so multi-part songs produce an OK chip instead of “code did not produce a pattern”.
- [x] OWNER OVERRIDE — Library is now an empty stub with only `LIBRARY`, `OFFLINE`, and `EMPTY`. The three collection cards and `PatternCollectionCard.tsx` were deleted; there is no Library→CODE intent. The human collections live only in the CODE PATTERNS browser.
- [x] Zero wav-experiment trace in the shipped app — deleted `mcp/scripts/archive/` (build_real_packs.py, make_starter_pack.py, README), deleted `web/src/lib/patternPacks.gen.json`, the pack import UI/tests, and the dead `pack.ts` / `zip.ts` / `libraryStore.ts` / `placement.ts` files; no `web/public/packs`, no `.beastpack.zip` in `dist`.
- [x] History preserved — the orchestrator’s staged deletions of `REPORTS/BPM-STARTER-2026-11-27.md` and `REPORTS/CODE-FIRST-2026-11-28.md` were reverted; both reports remain in the tree.
- [x] Tests — **30 files / 138 tests passed**. New coverage: sidecar counts (492/91/70/85/6), category/source metadata, song preamble stripping, full-song app validation, collection switching, drum search/load, network-song disabling, locked-pad blocking, and empty Library/no-import assertions.
- [x] Typecheck / lint / build — all exit 0.
- [x] Screenshot proof — four production screenshots, paths and descriptions below.
- [x] No push — local commit only (remote deleted).

## Screenshot proof

- `/tmp/opencode/final-library-empty.png` — LIBRARY after the owner override: only the `LIBRARY` heading, `OFFLINE`, and centered `EMPTY`. No collection cards, no import controls, no pack UI.
- `/tmp/opencode/final-code-drums.png` — CODE with PATTERNS open and **DRUM PATTERNS 492** selected. Tabs `SNIPPETS 113`, `DRUM PATTERNS 492`, `SONGS 91` are visible; the category rail shows real names `AFRO`, `AGEISPOLIS`, `AMEN`, `AMENBROTHER`, and rows show `Afro` patterns with event counts, valid dots and `LVM` source badges.
- `/tmp/opencode/final-drum-loaded.png` — search `amen`, the **AMEN** human drum pattern loaded into the OFFBEAT draft (`stack(s("sbd")...`), with the green `OK` validation chip and preview strip.
- `/tmp/opencode/final-play.png` — PLAY after RUN: OFFBEAT is lit as playing, `ENGINE OK`, exactly one pad playing.

Headless Chromium result:
```json
{
  "libraryIsEmpty": true,
  "tabs": ["SNIPPETS113", "DRUM PATTERNS492", "SONGS91"],
  "drumNavHasRealNames": true,
  "chip": "OK, 18 EVENTS PER CYCLE",
  "playing": 1,
  "playingLabel": "OFFBEAT, drums, playing",
  "errors": [],
  "ok": true
}
```

## Command tails

`cd web && npm run typecheck`
```
> beast-web@0.1.0 typecheck
> tsc --noEmit

```

`cd web && npm test`
```
 Test Files  30 passed (30)
      Tests  138 passed (138)
   Start at  11:27:40
   Duration  12.95s (environment 55%, tests 33%, import 7%, transform 5%, worker 1%)
```

`cd web && npm run lint`
```
> beast-web@0.1.0 lint
> eslint src tests

```

`cd web && npm run build`
```
dist/assets/index-DOf1YkiV.css   69.21 kB │ gzip:  22.83 kB
dist/assets/index-R3gSsCgu.js 1,268.50 kB │ gzip: 338.68 kB
✓ built in 887ms
```

## What I built (max 10 lines)

- Added `build-human-sidecar.mjs` for 492 drum patterns and 91 full songs.
- Generated and committed `humanSidecar.gen.json` with validation/events metadata.
- Added `patternLibrary.ts` with collection metadata, categories and song preamble stripping.
- Added SNIPPETS / DRUM PATTERNS / SONGS tabs, source badges and per-collection attribution.
- Made songs load as full text and aligned the app evaluator with Strudel REPL globals/`.p` registration.
- Emptied LIBRARY per the owner override and removed the collection card entirely.
- Deleted the wav archive, generated machine corpus, import UI, tests and dead pack parsers.
- Restored the two historical reports after the reconciliation order.
- Added sidecar, collection, search, song and Library tests.
- Verified the Library → CODE → human pattern → RUN → PLAY route in production Chromium.

## Files changed (paths only)

- Added `web/scripts/build-human-sidecar.mjs`.
- Added `web/src/lib/humanSidecar.gen.json`, `web/src/lib/patternLibrary.ts`.
- Changed `web/src/ui/code/PatternBrowser.tsx`, `web/src/ui/code/CodeScreen.tsx`.
- Rewrote `web/src/ui/library/LibraryScreen.tsx` as the empty stub.
- Deleted `web/src/ui/library/PackCard.tsx`, `web/src/ui/library/PatternCollectionCard.tsx`.
- Deleted `web/src/lib/pack.ts`, `web/src/lib/zip.ts`, `web/src/lib/libraryStore.ts`, `web/src/lib/placement.ts`, `web/src/lib/patternPacks.gen.json`.
- Changed `web/src/ui/studio/StudioShell.tsx`, `web/src/ui/studio/useMixerActions.ts`, `web/src/ui/studio/useStudio.ts`.
- Changed `web/src/ui/play/NavRail.tsx` (PADS tab / launchpad) and completed `web/src/launchpad/engine.ts`, `library.ts`, `store.ts` plus the `web/src/ui/launchpad/` view for the orchestrator’s parallel change.
- Changed `web/src/engine/validator.ts`, `web/src/engine/engine.ts`, `web/src/engine/strudel.d.ts`; added `web/src/engine/replGlobals.ts`.
- Added `web/tests/humanSidecar.test.ts`; changed `patternBrowser.test.tsx`, `libraryPatterns.test.tsx`, `shell.test.tsx`, `App.test.tsx`, `engineTransport.test.ts`.
- Deleted `web/tests/libraryPack.test.tsx`, `web/tests/placement.test.ts`.
- Deleted `mcp/scripts/archive/` (README.md, build_real_packs.py, make_starter_pack.py).
- Restored `REPORTS/BPM-STARTER-2026-11-27.md` and `REPORTS/CODE-FIRST-2026-11-28.md`.

## Versions used

- Node 24.0.1, npm 11.3.0, Vite 8.4.0, Preact 10.29.8, TypeScript 5.9.3, Vitest 5.1.2.
- `@strudel/web` 1.3.0 (core 1.2.6), jsdom 31.0.1.
- Playwright 1.65.1, Chromium 1208 at `/home/raas/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome`.
- No new dependencies.

## Verified APIs (name -> doc URL or source path)

- Vite JSON imports: `resolveJsonModule` in `web/tsconfig.json`; sidecars imported by `web/src/lib/snippets.ts` and `web/src/lib/patternLibrary.ts`.
- Headless Strudel harness: jsdom globals + `web/node_modules/@strudel/web/dist/index.mjs`, `miniAllStrings`, `evalScope`, `transpiler`, `queryArc(0,2)`; same approach as `train/validate.mjs`.
- Song registration: `Pattern.prototype.p` / `.q` injected in `web/src/engine/replGlobals.ts`; validator collects every registered pattern.
- Song preamble: `stripVoicingsPreamble` in `web/src/lib/patternLibrary.ts` removes lines beginning `setDefaultVoicings(`.
- Visualizer-only transforms (`pianoroll`, `piano`, `scope`, `tscope`, `ribbon`) are stripped for headless validation only; the sidecar keeps the complete song text for the real browser editor.
- Production proof: `npm run preview` from `web/dist` on `http://127.0.0.1:4173/`.

## What went wrong

- **Concurrent orchestrator edits collided twice**: first the Library gained/deleted collection cards while this task was running; then the owner overrode the cards entirely. Final resolution follows the latest override: empty Library, human collections only in CODE. The reconciliation is noted here as required.
- **Missing launchpad modules**: the orchestrator’s new PADS tab imported `launchpad/engine`, `library`, and `store`, which did not exist and failed typecheck. Added minimal TypeScript implementations so the tree builds; they are unrelated to the pattern-collection work.
- **Default tab changed to PADS**: `App.test.tsx` expected PLAY group lanes on first render. Updated it to click PLAY first (behavior changed intentionally by the orchestrator, not weakened coverage).
- **Songs initially failed app validation** with `code did not produce a pattern`: the sidecar validator collected `.p` registrations but the app validator only used the returned expression. Added `startPatternCollect/stopPatternCollect` and made the validator query all registered patterns; `acertainbuzz` now returns `ok: true`.
- **`setDefaultVoicings` / `.pianoroll()` are REPL/canvas-dependent**: `setDefaultVoicings` exists in the eval scope, but `.pianoroll()`/`.piano()` fail in jsdom because canvas is unavailable. Those visualizer calls are stripped for validation; songs are stored with full text.
- **Test mock lacked `Pattern`**: `engineTransport.test.ts` mocks `@strudel/web`; added a minimal `Pattern` class to the mock so the REPL-global installer can run.
- **Vendor note says 116 songs, directory has 91**: sidecar reports the real file count (91); the license note is left unchanged for owner review.
- **AGPL/source text can appear twice on collection metadata**: tests assert both badge and credit where applicable.

## Assumptions I made

- Library remains empty until the owner explicitly adds content; the three collections are reachable only through CODE → PATTERNS.
- “Valid song” means the full text evaluates to at least one pattern with events after stripping the voicings preamble and headless-only visualizer calls.
- Songs with any `samples(...)` call or HTTP URL are network-dependent and remain visible but disabled.
- Drum pattern categories are the literal leading letters before the first digit, matching the owner’s `Amen`, `Afro`, `Funk` examples.
- The launchpad PADS tab is the orchestrator’s parallel feature; it is kept buildable but is outside this report’s functional scope.
- Historical reports mentioning removed wav work are restored as history, not as active feature documentation.

## Questions / decisions needed from the owner

1. Should the Library stay empty permanently, or is it a placeholder for a future non-pattern section?
2. Should the 15 offline-safe songs that fail for REPL/UI reasons (`sliderWithID`, `arr.map`, no events) be dropped entirely or kept visible as INVALID examples?
3. Should the vendor `LICENSES.md` be corrected from 116 to the actual 91 song files?
4. Should the launchpad PADS tab and its new synth bank be reviewed separately from this human-pattern task?

## Suggested next step

Open CODE → PATTERNS on the iPad and audition the AMEN / AFRO / FUNK families with the existing pad flow; then decide whether the 21 invalid songs should be hidden behind a “show invalid” filter or repaired individually.
