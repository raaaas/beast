# REPORT CODE-FIRST
Agent/model: DeepSeek V4.1 Flash (BEAST coding agent)
Milestone: Code-first Library   Status: DONE

## Acceptance checks

- [x] Wav assets removed — `web/public/packs/` no longer exists (starter + 6 Drum Abuse zips deleted); `find web/dist -name '*.beastpack.zip'` returns nothing after a clean production build.
- [x] Wav-pack experiments archived — `build_real_packs.py` and `make_starter_pack.py` moved to `mcp/scripts/archive/` with `README.md`: “wav pack experiments, disabled by owner decision 2026-11-28 — code music only”.
- [x] Bundled wav UI/scripts dropped — deleted `BundledPacks.tsx`, `usePreviewPlayer.ts`, `bundledPacks.gen.ts`, `gen-bundled-packs.mjs`, and their tests. No `STARTER PACK`, `drumabuse`, or `IMPORT <n> HATS` text remains in `web/src`; the Library test asserts their absence.
- [x] Library leads with patterns — card shows **113 patterns / 105 offline-safe / 99 validated / 32 categories**, AGPL-3.0 badge and exact credit `Patterns: piatra-automation/strudel-snippets (AGPL-3.0)`.
- [x] OPEN IN CODE handoff — jumps to CODE with PATTERNS open; the search input is focused (asserted by unit test and Playwright `document.activeElement`). Closing PATTERNS clears the one-shot intent.
- [x] Generic import stays secondary — small ghost `IMPORT PACK` button with tooltip `for future MCP stem packs — code packs coming`; file-picker path, lazy zip storage, sample registration, and GENERATE PADS remain wired for future MCP stems.
- [x] Empty state exact — `PATTERNS ARE THE INSTRUMENT — OPEN CODE TO BROWSE 113 PATTERNS.`
- [x] Tests updated, not weakened — starter/wav tests replaced by pattern-collection tests; generic pack/lazy-zip tests retained; placement tests retained for pack pad generation. Result: **31 files / 142 tests passed**.
- [x] Typecheck / lint / build — all exit 0.
- [x] Screenshot proof — three production screenshots captured from the running app; paths and descriptions below.
- [x] No push — remote untouched (GitHub repo deleted per owner).

## Screenshot proof

- `/tmp/opencode/code-first-library.png` — LIBRARY home: “Strudel Snippets” pattern card with 113/105/99/32 stats, AGPL badge, exact source credit, large lime **OPEN IN CODE** button, and the empty-state line. No wav pack, starter pack, sample list, or bundled-pack button is visible.
- `/tmp/opencode/code-first-code.png` — CODE after **OPEN IN CODE**: PATTERNS panel open with `techno` search, `2 / 113 patterns`, Techno Beat/Techno Template rows, Techno Template loaded into the OFFBEAT draft (`s("bd(3,8)")`, `.cpm(130)`), and the green validation chip (`data-tone="ok"`, title `OK, 60.5 EVENTS PER CYCLE`).
- `/tmp/opencode/code-first-play.png` — PLAY after RUN: the OFFBEAT pad is lit/highlighted as playing, engine status `ENGINE OK`, transport running; exactly one pad is in the playing state.

Headless Chromium result:
```json
{
  "libraryLeadsWithPatterns": true,
  "wavPacks": 0,
  "counts": { "patterns": 1, "offline": 1, "valid": 1, "categories": 1 },
  "focused": true,
  "loaded": true,
  "chip": "OK, 60.5 EVENTS PER CYCLE",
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
 Test Files  31 passed (31)
      Tests  142 passed (142)
   Start at  11:00:44
   Duration  12.24s (environment 56%, tests 31%, import 6%, transform 5%, worker 1%)
```

`cd web && npm run lint`
```
> beast-web@0.1.0 lint
> eslint src tests

```

`cd web && npm run build`
```
dist/assets/index-Bxcsxc4g.css   56.92 kB │ gzip:  21.17 kB
dist/assets/index-COc605mU.js   846.23 kB │ gzip: 270.85 kB
✓ built in 895ms
```

## What I built (max 10 lines)

- Removed the starter and six Drum Abuse wav packs plus all bundled wav-pack discovery UI.
- Archived the two wav-pack builder scripts with an explicit owner-decision note.
- Rebuilt LIBRARY around a data-driven Strudel Snippets collection card.
- Added the exact 113/105/99/32 counts from `snippetSidecar.gen.json` and the AGPL credit.
- Added `OPEN IN CODE`, which opens and focuses the pattern browser.
- Kept the generic `IMPORT PACK` file picker as a small secondary control with a future-MCP tooltip.
- Kept lazy zip storage, on-demand sample registration, and smart pad placement for future MCP stems.
- Replaced wav/starter tests with pattern-collection and navigation tests.
- Verified the full route Library → CODE → load → RUN → PLAY in production Chromium.
- Captured the three required screenshots under `/tmp/opencode/`.

## Files changed (paths only)

- Deleted `web/public/packs/starter.beastpack.zip` and `web/public/packs/drumabuse-*.beastpack.zip` (gitignored; removed from working tree and dist).
- Deleted `web/src/lib/bundledPacks.gen.ts`, `web/scripts/gen-bundled-packs.mjs`, `web/src/ui/library/BundledPacks.tsx`, `web/src/ui/library/usePreviewPlayer.ts`.
- Added `web/src/ui/library/PatternCollectionCard.tsx`.
- Changed `web/src/ui/library/LibraryScreen.tsx`, `web/src/ui/library/PackCard.tsx`.
- Changed `web/src/ui/code/CodeScreen.tsx`, `web/src/ui/code/PatternBrowser.tsx`, `web/src/ui/studio/StudioShell.tsx`.
- Changed `web/src/lib/pack.ts`, `web/src/lib/placement.ts`.
- Moved `mcp/scripts/build_real_packs.py` and `mcp/scripts/make_starter_pack.py` to `mcp/scripts/archive/`; added `mcp/scripts/archive/README.md`.
- Deleted `web/tests/starterPack.test.tsx`, `web/tests/bundledPacks.test.ts`, `web/tests/previewPlayer.test.tsx`.
- Added `web/tests/libraryPatterns.test.tsx`; updated `web/tests/libraryPack.test.tsx`, `web/tests/placement.test.ts`, `web/tests/shell.test.tsx`.
- Added `REPORTS/CODE-FIRST-2026-11-28.md`.

## Versions used

- Node 24.0.1, npm 11.3.0, Vite 8.4.0, Preact 10.29.8, TypeScript 5.9.3, Vitest 5.1.2.
- Playwright 1.65.1, Chromium 1208 at `/home/raas/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome`.
- No new dependencies.

## Verified APIs (name -> doc URL or source path)

- Pattern sidecar: `web/src/lib/snippets.ts` imports `snippetSidecar.gen.json` (Vite JSON import, `resolveJsonModule` enabled in `web/tsconfig.json`).
- Cross-screen intent: `StudioShell` state (`patternsRequested`) → `CodeScreen` prop `openPatterns` → `PatternBrowser` mount effect focusing `HTMLInputElement` (`web/src/ui/code/PatternBrowser.tsx`).
- Production static serving: `npm run preview` from `web/dist`; screenshots captured against `http://127.0.0.1:4173/`.
- Generic pack path remains `readPackZip` (central-directory index) → `buildPackSamples(pack, names)` → `engine.loadSamples` → `placePads` (`web/src/lib/pack.ts`, `web/src/lib/placement.ts`).

## What went wrong

- **Scope changed mid-task**: the wav preview/→ PAD/bundled-pack work had just been committed as `9c717a6`; those wav-first parts were then deleted per the owner decision. Browser handlers, preview hook, bundled list, generated module, and builder script were removed; the generic pack and placement layers were kept because they serve future MCP stems.
- **Wav zips were gitignored**: `git rm` failed with `pathspec 'web/public/packs/starter.beastpack.zip' did not match any files`; confirmed via `git check-ignore` (`*.beastpack.zip`) and removed the directory with `rm -rf`. A clean build verified no zips remain in `dist`.
- **Concurrent commit swept the tree**: an automatic commit (vendor human-pattern collections) landed while this work was dirty, combining the code-first edits with unrelated vendor files. The tree was split locally into a vendor commit followed by the required `web: code-first Library` commit.
- **Restored placement test had the old wav expectation**: after restoring from `9c717a6`, it expected replacement at `p1-1` while the fixed helper correctly skipped locked/playing `p0-0`/`p0-1`; updated the expectation to `p0-2`/`p0-3`.
- **AGPL text appears twice in the card** (badge and credit), so the test asserts two matches instead of one; both are the same license state.
- **Validation chip visually truncates** in the 1280 px screenshot (`OK, ...`) because the editor column is narrow; the full text is in the chip `title` and the E2E asserts `data-tone="ok"` plus `OK, 60.5 EVENTS PER CYCLE`.

## Assumptions I made

- LIBRARY currently hosts one collection card; the card is shaped to add more collections later.
- “Remove wav packs” means removing the shipped assets and wav-first UI, while retaining the generic `.beastpack.zip` import path for future MCP stem packs.
- Archived scripts stay in the repo for history but are not referenced by the app or build.
- `IMPORT PACK` should remain usable even with no packs shipped, so it stays visible but visually subordinate.
- The pattern card counts come from the committed sidecar, not runtime validation.

## Questions / decisions needed from the owner

1. Should the archived wav-pack scripts be deleted permanently in a later cleanup, or kept in `mcp/scripts/archive/` indefinitely?
2. Should the newly vendored `vendor/human-patterns` collection become a second Library card (it has its own generated `patternPacks.gen.json` but is not wired into the UI yet)?
3. Should `IMPORT PACK` be hidden entirely until MCP stem packs exist, or stay as the secondary future-facing control?

## Suggested next step

Wire the human-pattern collection from `vendor/human-patterns` into a second Library card with its own counts and license, reusing `PatternCollectionCard`, then verify the Library → CODE → RUN path again on the iPad.
