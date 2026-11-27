# beast-mcp: music analysis server

Purpose: run on a machine with a GPU (home PC, rented box, or a Kaggle notebook behind a tunnel). It listens to songs and returns exactly what BEAST's AI needs: tempo, key, sections, stems, drum and note transcriptions, and a compact text grid. Its output is a **track pack** that the iPad imports. At the party the server is NOT needed.

It is an MCP server, so any MCP client (Claude, the coding agents, the iPad later, an inspector tool) can call it. The language is Python because the audio ML libraries live there.

Read SPEC.md first for the overall picture.

---

## 1. Stack

- Python 3.11+, official MCP Python SDK (FastMCP). Verify the real API in the SDK docs/source before coding.
- Transport: streamable HTTP (for the tunnel) and stdio (for local clients). Bind to 127.0.0.1 by default.
- GPU work: PyTorch (CUDA if present, CPU fallback with a clear warning).
- Audio decode: ffmpeg. Analysis: librosa. Beats/downbeats: `beat_this` preferred, `madmom` fallback. Stems: Demucs (`htdemucs`; use a newer separation model only if it installs and beats it in a quick listening test). Notes: `muscriptor` (best quality, but license-restricted, see section 9) with `basic-pitch` (Apache 2.0) as the default fallback. The coder must confirm each package installs and works on the target machine, and list versions in the report.
- Jobs: single worker queue, one GPU job at a time, results cached on disk by file hash.
- Config via env or `config.toml`: `BEAST_DATA_DIR`, `BEAST_TOKEN`, `BEAST_PORT`, `DEVICE`.

## 2. Folder layout on the server

```
BEAST_DATA_DIR/
  inbox/                 uploaded or dropped source audio (only place the server may read from)
  work/<track_id>/       intermediate files, cached
  packs/<track_id>/      finished track packs
  jobs.sqlite            job table
```

`track_id` = first 12 hex chars of the sha256 of the audio file.

## 3. Tools

All tools return JSON. Long tools are async: they return `{job_id}` and the client polls `job_status`.

1. `add_track(source: string, title?: string, artist?: string)`
   `source` is a filename already in `inbox/` or an https URL the server may download (URL download optional, off by default). Returns `{track_id, duration_s}`.

2. `analyze_track(track_id: string, depth: "quick" | "full" = "full")`
   Returns `{job_id}`. Result file `work/<id>/analysis.json`:
   ```json
   { "track_id":"...", "bpm":128.0, "bpm_confidence":0.93, "time_signature":"4/4",
     "beats":[0.46, 0.93], "downbeats":[0.46, 2.34], "key":"A minor", "key_confidence":0.71,
     "lufs":-9.4, "duration_s":412.3,
     "sections":[{"start_bar":1,"end_bar":17,"label":"intro","energy":0.35}],
     "energy_curve":[0.31, 0.33] }
   ```
   `quick` = tempo, key, downbeats only. `full` = plus sections and energy.

3. `separate_stems(track_id: string)`
   Returns `{job_id}`. Writes `work/<id>/stems/{drums,bass,other,vocals}.wav` (44.1 kHz, 16-bit, stereo). Free GPU memory afterwards.

4. `transcribe_drums(track_id: string)`
   Needs stems. Method (no ML needed first): on the drums stem, split into three bands (low about 20-150 Hz = kick, mid about 150-2500 Hz = snare/clap, high above 5 kHz = hats/cymbals), detect onsets per band, snap onsets to a 16th-note grid using the beat grid, keep those above an adaptive threshold. Returns `{job_id}`; result `work/<id>/drums.json`: per bar, per lane (K, S, H), a 16-character string of `x` and `.`.

5. `transcribe_notes(track_id: string, stem: "bass" | "other" | "vocals", kind: "mono" | "poly" = "mono", engine: "basic-pitch" | "muscriptor-small" | "muscriptor-medium" | "muscriptor-large" = "basic-pitch")`
   Quantize note starts to a 16th grid using the beat grid, merge short gaps. Result `work/<id>/notes_<stem>.json`: list of `{bar, step, midi, length_steps}`. The default stays `basic-pitch` so the server works with a permissive license; MuScriptor engines are opt-in (section 9).

5b. `transcribe_mix(track_id: string, engine: "muscriptor-medium" | "muscriptor-large", instruments?: string[])`
   Runs MuScriptor on the full mix (it was trained on mixes, so no stems are required). `instruments` are MuScriptor group names (use its `list-instruments` output) and improve results when you know what is in the track, for example `["synth_lead", "acoustic_bass"]`. Result `work/<id>/mix_notes.json`: notes with `{bar, step, midi, length_steps, group}`, quantized the same way. Used by `to_grid` for the M (melody) and B (bass) lanes when present.

6. `to_grid(track_id: string, from_bar: int, to_bar: int)`
   Pure formatting, synchronous. Returns BEAST-GRID text (section 5) for the bar range.

7. `make_pack(track_id: string, loop_bars: int[] = [4, 8])`
   Returns `{job_id}`. Runs whatever is missing (analyze, stems, transcriptions), then builds the pack (section 4). Result `{pack_path, size_mb}`.

8. `list_tracks()` returns `[{track_id, title, bpm, key, status}]`.
9. `job_status(job_id: string)` returns `{state: "queued"|"running"|"done"|"error", progress: 0..1, message, result?}`.
10. `get_pack(track_id: string)` returns `{url, size_mb}`: an HTTP URL (authenticated) to download `<slug>.beastpack.zip`.

Optional (later): `code_from_grid(track_id, from_bar, to_bar, endpoint?)` calls an OpenAI-compatible model to turn a grid into Strudel code, for when a bigger model than the on-device one is wanted at home.

Resources (read-only): `beast://tracks/{track_id}/analysis`, `beast://tracks/{track_id}/grid`.

## 4. Track pack format (`<slug>.beastpack.zip`)

```
pack.json
grid.txt
stems/drums.wav  stems/bass.wav  stems/other.wav  stems/vocals.wav
loops/<stem>_<section>_<n>bars.wav     (bar-exact, loop-safe, loudness-normalized)
pads.json                              (suggested pads, array of Pad objects from SPEC.md)
```

`pack.json`:
```json
{ "format": 1, "id": "ab12cd34ef56", "slug": "my-track", "title": "", "artist": "",
  "bpm": 128.0, "key": "A minor", "bars": 208, "duration_s": 412.3,
  "sections": [ {"label":"drop","start_bar":33,"end_bar":65,"energy":0.9} ],
  "stems": ["drums","bass","other","vocals"],
  "loops": [ {"file":"loops/drums_drop_4bars.wav","stem":"drums","section":"drop","bars":4} ] }
```

Rules for loops: cut on downbeat boundaries, exactly N bars, apply a 5 ms fade at the edges, normalize to the same loudness per stem, compress to AAC/m4a only if the pack exceeds 150 MB (keep wav otherwise).

`pads.json` suggestions: one pad per loop. Code pattern: `s("<slug>_<stem>_<section>_<n>bars").loopAt(<n>)` (the coder verifies in the Strudel docs that `loopAt` fits a sample to N cycles at the current tempo). Group by stem: drums, bass, synth (for "other"), sample (for "vocals"). Samples are registered on the iPad under the name `<slug>_<stem>_<section>_<n>bars`.

## 5. BEAST-GRID text format (v1)

Compact, human-readable, small-model friendly. One block per bar, 16 steps per bar.

```
#BEAST-GRID v1 bpm=128 key=Am steps=16
bar 1
K: x...x...x...x...
S: ....x.......x...
H: ..x...x...x...x.
B: a1..a1..c2..a1..
M: e4--....g4--....
```

- Drum lanes `K`, `S`, `H` (optionally `P` for percussion): `x` hit, `.` rest.
- Note lanes `B` (bass), `M` (melody/other): note name with octave (`a1`, `c#2`, `bb3`) at the step where it starts, `-` while held, `.` rest. Lowercase, flats as `b`, sharps as `#`.
- Repeated bars are allowed to be written as `bar 5 = bar 1` to save tokens.
- A parser and a printer live in BOTH Python (`mcp/`) and TypeScript (`web/src/lib/grid.ts`) and must round-trip: `parse(print(x)) == x`. The same JSON test vectors are used in both.

## 6. Security

- Bearer token required on the HTTP transport (`BEAST_TOKEN`). Reject without it.
- The server only reads from `inbox/` and only writes under `BEAST_DATA_DIR`. Reject path traversal (`..`, absolute paths, symlinks out of the tree).
- File size limit 500 MB, duration limit 20 minutes, configurable.
- No shell injection: call ffmpeg with an argument list, never a shell string.
- Log requests without logging the token. If exposed through a tunnel, use HTTPS only.

## 7. Acceptance tests (the coder must make these pass and paste the output)

1. Unit: BEAST-GRID round-trip passes on the shared JSON vectors, both languages.
2. Unit: path traversal attempts are rejected.
3. Integration: generate a 30 second synthetic 128 bpm four-on-the-floor test track with a script (kick, clap, hats, a bassline). `analyze_track` returns bpm within 127.5 to 128.5, downbeat positions within 30 ms of truth, key correct for the bassline.
4. Integration: `transcribe_drums` on the synthetic track gives K on steps 1,5,9,13 of every bar with at most 1 percent wrong cells.
5. Integration: `make_pack` produces a zip that passes a validator script (all files in `pack.json` exist, loops are exactly N bars long within 1 ms).
6. Protocol: connect with an MCP inspector client, list the tools, call `list_tracks`, `add_track`, `analyze_track`, `job_status`. Paste the transcript.
7. Resilience: kill the server during a job and restart; the job is marked error or resumed, never stuck.
8. Real-song smoke test by the owner (not the agent): 3 songs of different styles, owner listens to the stems and loops and reports quality problems.

## 8. Deployment notes

- Local: `python -m beast_mcp --stdio` for clients on the same machine.
- Remote GPU (Kaggle/Colab/rented): run with the HTTP transport on localhost and publish it with the same tunnel approach used for other notebook servers (reverse tunnel to a VPS with HTTPS and the bearer token). The notebook must keep `BEAST_DATA_DIR` on persistent storage or download the packs before the session ends.
- Provide `scripts/install.sh` (creates the venv, installs pinned requirements, downloads model weights once) and `scripts/selftest.sh` (runs acceptance tests 1 to 5).
- GPU memory: stems and note transcription never run at the same time; clear the CUDA cache between jobs.

## 9. MuScriptor integration (optional engine)

Source: https://huggingface.co/MuScriptor/muscriptor-large (also `-medium` about 300M and `-small` about 100M). Code: https://github.com/muscriptor/muscriptor. It converts audio to a MIDI-like note stream for many instruments at once.

Facts the coder must respect (verified from the model card):
- Install: `pip install git+https://github.com/muscriptor/muscriptor.git` (PyPI release was not out yet). Python: `TranscriptionModel.load_model("large")`, then `transcribe_to_midi("audio.wav")` or stream events with `transcribe(...)`. CLI: `muscriptor transcribe --model large audio.wav -o out.mid`. Verify these calls against the repo before using them.
- Input is resampled to 16 kHz mono and processed in 5 second chunks. Optional instrument conditioning (`instrument_group`) stabilizes results across chunks.
- Output has pitch, onset and offset and an instrument group (36 groups), but NO velocity. Drums are onset-only. It cannot write two same-pitch notes of the same instrument at once.
- The weights are gated: the owner must log in to Hugging Face and accept the conditions once, and the server needs an `HF_TOKEN` to download them.
- Known weak spots from the card: heavily processed audio, unusual timbres, dense mixes, and training data that leans pop and classical. Electronic music is exactly the risk, so measure before trusting it.

Integration rules:
1. Add a `muscriptor` extra to the install script. If the package or weights are missing, tools that ask for it must return a clear error and the server must keep working with `basic-pitch`.
2. Run it on the GPU, one job at a time, free memory afterwards. Prefer `medium` first; use `large` only if the listening test shows a real gain.
3. Drums: do NOT depend on it. First check whether its drum output keeps separate kick/snare/hat pitches. If it does not, keep the band-split method from `transcribe_drums` (tool 4). If it does, use it as a second opinion and report the agreement rate.
4. Always quantize its notes to the 16th grid from the beat tracker before writing BEAST-GRID.

License and rights (the owner must read this before shipping anything):
- The weights are CC BY-NC 4.0 (non-commercial), the code is MIT. The model card's conditions of use also prohibit transcribing music you do not have the necessary rights to. So: use MuScriptor only on your own productions, licensed tracks, royalty-free/CC material, or tracks you otherwise have the rights to. For a commercial product, ask Mirelo/Kyutai for terms or keep the engine off. This is not legal advice.
- Because of this, the engine is pluggable and OFF by default. Nothing else in BEAST may import `muscriptor` outside `mcp/engines/muscriptor.py`.

Extra acceptance tests for this section:
9. Engine off: with `muscriptor` not installed, the server starts, `transcribe_notes` with the default engine works, and asking for a muscriptor engine returns a clear error.
10. Engine on (owner machine only): on the synthetic 128 bpm test track, `transcribe_notes(stem="bass", engine="muscriptor-medium")` returns the right bass notes on the right steps with at most 5 percent wrong cells. Paste the comparison against `basic-pitch`.
11. Owner listening test on 3 rights-cleared techno tracks: report, per engine, whether bass and lead lines are recognizable when played back as MIDI.

## 10. Techno / psytrance profile (overrides defaults above where they conflict)

The target music is techno, trance and psytrance. Most public transcription and separation models are trained and benchmarked on pop, rock and classical, and no model found in a search (Nov 2026) is trained specifically for psytrance. So this section is about choosing tools that fit electronic music, and about measuring instead of trusting.

### 10.1 Add a genre hint
`analyze_track` and `make_pack` get an optional `genre_hint: "techno" | "psytrance" | "trance" | null`. It only sets defaults:
- BPM search range: techno 120 to 155, trance 128 to 145, psytrance 135 to 150. Apply an octave guard: if the tracker returns half or double of a value outside the range, fold it into the range and keep both candidates in `analysis.json` as `bpm_alt`. (Reference data: in the GiantSteps/Beatport tempo set, 34 psytrance tracks average about 143.6 BPM, and the annotated range runs from 85 to 190, which shows how often tempo octave errors happen.)
- Key: use EDM-specific key profiles instead of the classical defaults. Essentia's key algorithm has EDM profile options (`edma`, `edmm`) derived from the EDM key research; verify the exact option names in the Essentia docs. Report `key_confidence` and keep the second-best key. Psytrance basslines are often one or two notes, so a low-confidence key is normal: say so instead of guessing.

### 10.2 Tool choices for electronic music
1. **Stem separation:** default `htdemucs_ft`; add `engine: "bs-roformer"` as the quality option. A 2026 comparison reports clearly better bass separation for BS-RoFormer than htdemucs (about 11.3 dB vs 8.6 dB), and bass matters most for psytrance. Weights: `anvuew/BS-RoFormer` on Hugging Face and the community training scripts `Eddycrack864/Music-Source-Separation-Training`; a smaller `HiDolen/Mini-BS-RoFormer-V2-46.8M` trades about 1 dB for roughly 3x speed. All of these were benchmarked on MUSDB (pop/rock), not on techno, and kick/bass overlap with sidechain is hard for any of them. The coder must check each model's license before bundling it, and the owner must listen to results on his own tracks.
2. **Bass and lead notes:** psytrance and techno basslines and leads are mostly monophonic. Expect a monophonic pitch tracker (pYIN or CREPE) on the separated bass stem, then snapping to the 16th grid, to beat a general multi-instrument model here. Build it as `engine: "mono-pitch"` and compare against `basic-pitch` and `muscriptor` on the same stem. Keep MuScriptor as one optional engine (also good for sampler material and for pads/chords); do not make it the default.
3. **Drums:** do not use a pop-trained drum transcriber as the main path. Order of preference:
   a. The band-split method from tool 4 as the baseline (kick/clap/hat lanes).
   b. A genre-specific drum transcriber trained by the owner: electronic drums are one-shots triggered on a grid, so synthetic training data matches real techno closely. See 10.4.
   c. Optional second opinion: D-Composer (a 2026 language-model approach that transcribes drums and extracts the one-shots; its paper reports better average accuracy than the IDM and ADTOF baselines on synthetic electronic drum timbres). The coder checks whether code and weights are actually released before planning on it.
4. **Beat/downbeat:** keep `beat_this`; verify on the tempo test set below.

### 10.3 New tools
- `extract_oneshots(track_id: string, classes: ("kick"|"snare"|"clap"|"hat"|"perc")[] = ["kick","hat"])`: pulls individual drum hits out of a track so they can become sampler pads. Research implementation: DOSE (Drum One-Shot Extraction from Music Mixture, arXiv 2504.18157; the paper says code and a checkpoint are available, the coder locates them). Fallback with no ML: take the cleanest isolated hits from the separated drum stem using the onset list (hits with the least overlap before the next onset), trim, fade, normalize. Output goes into the pack under `oneshots/` and `pads.json` gets one-shot pads.
- `generate_sample(prompt: string, bpm: float, bars: int = 4, kind: "loop"|"oneshot"|"riser"|"fx", engine: "ace-step"|"stable-audio-open", seed?: int)`: makes new material for the sampler pads from text. Engines: ACE-Step 1.5 (MIT license, released Jan 2026, runs in about 8 GB VRAM; its model card lists text-to-music, cover, repaint and other modes) and Stable Audio Open (short loops, effects and one-shots; Small up to about 11 s, 1.0 up to about 47 s; its community license is free only under US$1M annual revenue; Stable Audio 3.0 from May 2026 has open Small and Medium models under the same license, verify the current terms). None is proven for psytrance, so the owner should test prompts such as "psytrance rolling bassline 145 bpm, one bar". Always post-process: detect the real BPM, time-stretch to exactly `bpm`, cut to exactly `bars`, loop-safe fade, loudness normalize. Reject the result if the tracker disagrees with the requested BPM by more than 1 percent.
- Not for v1: Magenta RealTime (open-weight, steerable in real time) is interesting for live use but it is a different architecture from the pad system; evaluate after M6.

### 10.4 Own drum transcriber (optional milestone M5b, after M5)
Goal: kick, snare/clap, closed hat, open hat, percussion lanes with 16th-grid output, trained for techno and psytrance.
- Method (from the 2026 paper "Towards Realistic Synthetic Data for Automatic Drum Transcription", code at github.com/pier-maker92/ADT_STR; verify): synthesize training audio from drum MIDI by triggering one-shots, then train a sequence-to-sequence transcriber. It reports state of the art on ENST and MDB using synthetic data from MIDI plus one-shot libraries.
- For BEAST: generate techno/psytrance drum patterns programmatically (the same pattern generator as SPEC M7), render them with the owner's own one-shot kits (kicks with long tails, rolling hats, claps, offbeat open hats), add the usual mix: bass and pad layers, sidechain pumping, reverb, a master compressor, random EQ. Train, then test on stems from the owner's own finished tracks, where the true MIDI is known (the DAW project is the ground truth).
- Acceptance: on 10 of the owner's own tracks, kick F1 above 0.95 and hat F1 above 0.85 at the 16th grid; report confusion between clap and snare.

### 10.5 Test data for electronic music
- GiantSteps tempo set: 664 two-minute Beatport previews with tempo annotations, including techno, trance and psy-trance subsets (github.com/GiantSteps/giantsteps-tempo-dataset). GiantSteps key and the Beatport EDM key set (via `mirdata`) have key labels; the psytrance part of the key data is tiny, so treat key results for psytrance as weak evidence.
- The audio belongs to Beatport; use it only to evaluate locally and never put it in the repo or in a pack.
- Acceptance: report BPM accuracy (within 4 percent, and within 4 percent allowing octave errors) for techno, trance and psy-trance separately, with and without the genre hint, and key accuracy with default and EDM profiles. The genre hint must improve or keep the numbers; if not, remove it.
- The owner's own productions are the best test set: known BPM, key, MIDI and stems. Prefer them for every transcription test.
