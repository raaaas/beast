# BEAST

An iPad live-coding DJ console. Launchpad-style pads; each pad is Strudel code
or a sample/stem. An on-device small LLM edits pad code live, quantized to the
beat. A GPU server (MCP) produces "track packs" the iPad imports.

**Music never stops.** Every failure path leaves the current loop playing.

## Layout

| Path | What |
|---|---|
| `design/` | Stitch exports (`design/stitch/`), design system (`design/DESIGN.md`) |
| `web/` | beast-web — the app (Vite + TypeScript + Preact + Tailwind) |
| `ios/` | beast-ios — thin native shell (M3) |
| `mcp/` | beast-mcp — GPU analysis server (M5), spec in `MCP.md` |
| `train/` | data factory + LoRA training (M7) |
| `REPORTS/` | one report per session |

## Web commands (from `web/`)

```
npm run dev        # dev server
npm run typecheck  # tsc --noEmit (strict)
npm test           # vitest
npm run lint       # eslint
npm run build      # production build
```

## Status

| Milestone | State |
|---|---|
| M0–M2b | web shell, engine, stores, visual editors — done |
| M4 | AI controller (Mock/OpenAI) — done |
| M5 | MCP server + Library — done |
| M7 | data factory + LoRA scripts — done |
| M8 | autosave/panic/accessibility/offline hardening — done |
| M3 + M6 | iOS shell + MLX runner — **source delivered; owner build required** (`ios/README.md`) |
| iOS CI | `.github/workflows/ios-build.yml` — unsigned IPA for sideloading; **workflow unrun here, owner Actions run required** |

See `REPORTS/` for evidence per milestone.
