# beast-mcp

CPU-first BEAST analysis/transcription server. See `../MCP.md`.

```bash
./scripts/install.sh
BEAST_DATA_DIR=/path/to/data .venv/bin/python -m beast_mcp --stdio
BEAST_DATA_DIR=/path/to/data BEAST_TOKEN=secret BEAST_PORT=8765 \
  .venv/bin/python -m beast_mcp --http   # streamable HTTP on 127.0.0.1
```

Put source audio in `$BEAST_DATA_DIR/inbox/`. The MCP tools are `add_track`,
`analyze_track`, `separate_stems`, `transcribe_drums`, `transcribe_notes`,
`to_grid`, `make_pack`, `list_tracks`, `job_status`, `get_pack`.

Heavy optional engines are pluggable and off by default: Demucs/CPU torch,
basic-pitch and MuScriptor are not installed in the base requirements. Tools
return a clear error and the rest of the server keeps working. The baseline
CPU path uses librosa beat/chroma analysis, a band-split drum transcriber and
pyin monophonic notes.

Run `./scripts/selftest.sh` for acceptance tests 1-5/7 (grid, security,
synthetic analysis, drums, pack, restart).
