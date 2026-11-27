# Sample / track sources for the BEAST Library

Research date: 2026-11-27. Purpose: fill the Library screen with **legal, free** material
without needing the GPU server. Verified-live means this repo's agent loaded the site
successfully; other entries are long-established sites that block automated fetches
(403) — check them in a normal browser before relying on them.

## How material gets into BEAST

1. **Pack import (works today):** build or download a zip, add `pack.json` + audio,
   import via the Library screen (M5 import reads any zip with `pack.json`; loops under
   `loops/`, pads auto-generated from `pads.json`).
2. **Raw samples (M5+):** Strudel's bundled sounds (`sbd`, `sd`, `hh`, `cp`, noise,
   oscillators) already cover code pads; imported pack samples register under
   `<slug>_<stem>_<section>_<n>bars` names.
3. **Full tracks (MCP server path):** drop audio into `inbox/` → `add_track` →
   `analyze_track` / stems / grid → `make_pack`. This is where the sources below shine:
   CC tracks + stems beat pop-trained models.

## Sources

| Source | What you get | License | How to use in BEAST | Status |
|---|---|---|---|---|
| [Freesound](https://freesound.org) | One-shots, loops, field recordings (search by tag + license filter) | Per-file CC0 / CC-BY / CC-BY-NC — filter to **CC0** for zero obligations | Download wavs → zip with `pack.json` → Library import | **Verified live** |
| [ccMixter](https://ccmixter.org) | Full CC tracks, **stems**, a cappellas ("pells") | Per-track CC (BY / BY-NC / BY-SA) — check each track page | Stems = ready-made `stems/` folder for packs; tracks = MCP analysis material | **Verified live** |
| [dig.ccMixter](http://dig.ccmixter.org) | Liberal-licensed track subset, searchable by BPM/instrument | Attribution-required, free to use | Full tracks for the MCP pipeline | **Verified live** (same org) |
| [BBC Sound Effects](https://sound-effects.bbcrewind.co.uk) | ~33k+ SFX and ambience wavs | **RemArc licence**: personal, educational, research — **not** for public performance | One-shot/perc pads in private prep only | Site blocks bots — verify in browser |
| [Free Music Archive](https://freemusicarchive.org) | Full CC tracks, genre-searchable (has electronic) | Per-track CC, clear license badge | MCP `inbox/` material | Blocks bots — verify |
| [Musopen](https://musopen.org) | Public-domain classical recordings | CC0 / PD options (account for downloads) | Safe full-track tests for analyze/transcribe | Blocks bots — verify |
| [Cambridge-MT multitracks](https://www.cambridge-mt.com/ms/mtk/) | Free multitrack stems of real produced songs (mixing-practice library) | Free for education/practice with per-track terms | The best free **stems** source for testing `separate_stems` ground truth vs real stems | Blocks bots — verify |
| [Looperman](https://www.looperman.com) | User loops (drums/synths), genre tags incl. techno/psy | Royalty-free with terms; quality varies | Loop wavs into packs; check per-loop license | Blocks bots — verify |
| [MusicRadar SampleRadar](https://www.musicradar.com) | Free themed sample packs (wavs) | Royalty-free | Direct pack material | Blocks bots — verify |

## Explicitly avoided

- Splice, Loopcloud: paid/subscriptions, license terms not repo-friendly.
- r/Drumkits and similar: license provenance usually unclear — do not build a
  distributable product on them; personal prep only, at your own risk.
- Any Beatport/GiantSteps audio: evaluation-only, never in repo or packs (MCP.md 10.5).

## Suggested starter move (no server needed)

1. Grab ~20 CC0 techno one-shots + loops from Freesound (kick, clap, hat, perc, stab).
2. Wrap them in a `pack.json` (`"format":1`, stems list = one-shots, loops entries) →
   import in the Library → GENERATE PADS.
3. For MCP testing: one ccMixter track (with stems) through `add_track → analyze →
   make_pack`, compare its real stems against Demucs output on the GPU box.

## Future MCP idea (not built)

`search_freesound(query, license="cc0")` tool → downloads into `inbox/` → `make_pack`
directly from a search. Freesound has a documented API with token auth
(https://freesound.org/docs/api/) — a natural M5b add-on; token held like `HF_TOKEN`,
never in the repo.
