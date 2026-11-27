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

M0 — scaffold. See `REPORTS/` for progress per milestone.
