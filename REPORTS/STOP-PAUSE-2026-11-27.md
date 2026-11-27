# REPORT STOP/PAUSE

Agent/model: DeepSeek V4.1 Flash (BEAST coding agent)
Milestone: Transport STOP/PAUSE   Status: DONE

## Acceptance checks

- [x] Engine `stop()` — hushes, calls Strudel `repl.stop()` (Cyclist clears its interval and `lastEnd`), resets the cycle offset and emits `{cycle:0,pos:0}` to the UI. `SafeEngine.stop()` also clears its last-good program so a later failed apply cannot resurrect the stopped loop.
- [x] Engine `pause()` / `resume()` — suspend/resume the real `getAudioContext()`; `ensureRunning()` refuses to resume a paused context, and pad taps explicitly call `ensureRunning(true)`/`resume()` first.
- [x] Transport UI — STOP (square) and PAUSE/RESUME (two bars/play triangle) are immediately right of the bar:beat counter, 44px desktop / 56px touch via the existing M8 touch rule. PANIC remains at the far right, unchanged.
- [x] States — STOP disabled when stopped; PAUSE disabled when stopped and swaps to a play icon while paused. `PAUSED`/`STOPPED` chips use `role=status`.
- [x] STOP semantics — pads cleared, clock reset to 001:1, a pad tap restarts the clock and plays again. PAUSE keeps pads and resumes exactly where it stopped.
- [x] Pad tap during pause auto-resumes; a scene launch or code RUN also marks the transport running. This is implemented in `transportReducer` (`pad-tap -> running`) and covered by tests.
- [x] PANIC behavior preserved — it still fades and starts the safe loop; it now marks the transport running, so it un-stops/un-pauses.
- [x] Tests — `npm run typecheck` 0, **25 files / 122 tests passed**, lint 0, build 0. New tests cover the reducer, StrudelEngine stop/pause/resume with a mocked Strudel module, SafeEngine stop/last-good, TransportBar interactions and pad-after-stop.
- [x] Production Chromium proof — start pad → STOP (0 playing, 001:1 frozen) → tap pad (1 playing) → PAUSE (PAUSED, clock frozen, pad still playing) → RESUME (playing, clock advances), no console errors.

### Command tails

`npm run typecheck`
```
> beast-web@0.1.0 typecheck
> tsc --noEmit

```

`npm test`
```
 Test Files  25 passed (25)
      Tests  122 passed (122)
   Start at  23:57:15
   Duration  11.24s (environment 55%, tests 33%, import 7%, transform 5%, worker 1%)
```

`npm run lint`
```
> beast-web@0.1.0 lint
> eslint src tests

```

`npm run build`
```
dist/assets/index-DMOEITcb.css   55.60 kB │ gzip:  20.99 kB
dist/assets/index-0tN8ph8Z.js   811.01 kB │ gzip: 262.44 kB
(!) Some chunks are larger than 500 kB after minification.
✓ built in 1.04s
```

Headless Chromium production run:
```
{
  "startedClock": "001:1", "startedPlaying": 1,
  "stoppedClock": "001:1", "stoppedClockAfter": "001:1", "stoppedPlaying": 0,
  "restartedClock": "001:1", "restartedPlaying": 1,
  "pausedClock": "001:1", "pausedClockAfter": "001:1", "pausedPlaying": 1,
  "resumedClock": "001:3", "resumedPlaying": 1,
  "errors": []
}
```

## What I built (max 10 lines)

- Added `stop()`, `pause()`, `resume()` to `Engine`/`PlayEngine` and `StrudelEngine`.
- Added `engine/audioTransport.ts` for scheduler stop, AudioContext suspend/resume and context recovery.
- `SafeEngine.stop()` clears last-good; pause/resume delegate.
- Added pure `transportReducer` with running/paused/stopped transitions and pad-tap/panic semantics.
- Added `useTransportControls` for Studio state, STOP clearing pads and PAUSE keeping them.
- Wired pad/scene/RUN/panic actions to mark the transport running and force-resume where appropriate.
- Added STOP and PAUSE/RESUME icon buttons beside the bar counter; PANIC untouched.
- Added `stop`/`pause` SVG paths to the existing 2px icon set.
- Added tests for reducer, engine, SafeEngine, PlayScreen interactions and pad-after-stop.
- Verified with a production Chromium run.

## Files changed (paths only)

- `web/src/engine/engine.ts`, `web/src/engine/audioTransport.ts`, `web/src/engine/safeEngine.ts`
- `web/src/engine/latency.ts` (pending latency type moved for the line limit)
- `web/src/ui/play/TransportBar.tsx`, `web/src/ui/play/icons.tsx`, `web/src/ui/play/transport.ts`
- `web/src/ui/studio/useStudio.ts`, `useTransportControls.ts`, `usePerformance.ts`, `usePanic.ts`, `useStudioPadActions.ts`, `StudioShell.tsx`
- `web/tests/PlayScreen.test.tsx`, `engineTransport.test.ts`, `transport.test.ts`, `safeEngine.test.ts`
- `REPORTS/STOP-PAUSE-2026-11-27.md`

## Versions used

- Node 24.0.1, npm 11.3.0, Vite 8.4.0, Preact 10.29.8, TypeScript 5.9.3, Vitest 5.1.2, `@strudel/web` 1.3.0 (core 1.2.6). No new dependencies.

## Verified APIs (name -> doc URL or source path)

- `Cyclist.stop()` clears the clock interval and resets `lastEnd`; `Cyclist.pause()` clears the interval but `now()` returns 0 when not started — `web/node_modules/@strudel/core/cyclist.mjs` lines 90–119.
- `repl.stop`, `repl.start`, `repl.pause`, `repl.setCps` — `web/node_modules/@strudel/core/repl.mjs` lines 113–119.
- `@strudel/web` `hush()` delegates to `repl.stop()` — `web/node_modules/@strudel/web/web.mjs` lines 59–61.
- Scheduler time is the AudioContext time: `getTime: () => audioContext.currentTime` — `web/node_modules/@strudel/webaudio/webaudio.mjs` line 109.
- `getAudioContext()` singleton — `web/node_modules/superdough/audioContext.mjs` lines 22–26.
- `AudioContext.suspend()/resume()` — MDN Web Audio API; used in `engine/audioTransport.ts`.
- Existing `WebRepl.stop()` declaration — `web/src/engine/strudel.d.ts`.

## What went wrong

- `engine.ts` grew past the 300-line limit after adding the methods. Moved stop/pause/resume context work to `engine/audioTransport.ts`, moved the pending-latency type to `latency.ts`, and trimmed comments; `engine.ts` is now 299 lines.
- `useStudio.ts` grew to 305 lines; compressed the `markReady` callback and blank lines to 298 without changing behavior.
- The first UI tests matched the `PAUSED` toast as well as the chip (`getByText` found two nodes). Tests now target the `role=status` chip.
- The fake engine `resume()` did not increment the existing `resumed` counter after pad-tap auto-resume changed the code path; updated the fake, not the production behavior.
- Pause intentionally uses only AudioContext suspension, not `repl.pause()`: `Cyclist.now()` returns 0 when paused, which would reset the displayed counter. Audio-context time freezes instead, so `onCycle`/the counter freeze without resetting. This is why no `repl.pause()` call is used.

## Assumptions I made

- PAUSE suspends the context without deactivating pads; the scheduler interval may keep running but its `getTime` source is frozen, so the audible/visual clock freezes.
- STOP calls the same `hush` path plus an explicit `repl.stop()`, resets cycle offsets and emits bar 1 immediately.
- A pad tap, scene launch or code RUN is a start gesture: it marks the transport running, resumes a paused context, and applies the program. Pad tap during pause therefore auto-resumes.
- STOP while paused releases the suspended context so the next pad tap can start cleanly.
- PANIC now marks the transport running before fading and applying the safe loop; it is never disabled by STOP/PAUSE.
- AI AUTO keeps running across STOP/PAUSE; STOP only deactivates pads, as requested. PANIC still cancels in-flight AI.

## Questions / decisions needed from the owner

1. Should STOP also cancel an in-flight AI generation/AUTO loop, or is pad deactivation enough?
2. Should the paused/stopped chip be shown on narrow widths too? It is currently always shown when paused/stopped; the normal latency/status chip remains `md`-only.
3. Should a mixer change while paused remain silent until resume (current behavior), or auto-resume? Current behavior keeps the pause.

## Suggested next step

Sideload the fresh CI IPA and confirm STOP/PAUSE on the iPad with the real AudioContext and a USB-C route. The production Chromium run here proves the state/clock/pad transitions; iOS AudioContext suspension semantics are the remaining hardware check.
