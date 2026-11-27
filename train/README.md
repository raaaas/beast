# BEAST M7 data factory and LoRA training

Everything here is CPU-runnable except `train_lora.py`'s real training step.
The committed `data/*.jsonl` files are generated artifacts; audio and model
weights are never committed.

## Regenerate

```bash
python3 -m venv train/.venv
train/.venv/bin/pip install -r train/requirements.txt

# Optional: make the 30 s synthetic audio fixture used by pytest (M5 script)
train/.venv/bin/pip install librosa soundfile   # if not in the venv
python3 mcp/scripts/make_test_track.py --out /tmp/beast-m5

./train/build_dataset.sh          # ~35 s on this machine
train/.venv/bin/pytest -q train/tests
node train/validate.mjs --selftest
```

`build_dataset.sh` runs the generator, the Node validator (actual
`@strudel/web` from `web/node_modules`), edit-pair creation, grid rendering and
noise augmentation. Sizes are ~9.7 MiB total; each file is < 4 MiB.

## Kaggle (16 GB GPU)

1. Upload/clone this repo into `/kaggle/working/beast` and `cd beast`.
2. Cell 1 — install:
   ```bash
   !pip install -r train/requirements.txt
   ```
   Kaggle already ships a CUDA torch; if pip replaces it, restart the runtime
   once. `bitsandbytes` is needed for 4-bit.
3. Cell 2 — verify without downloading weights:
   ```bash
   !python train/train_lora.py --dry-run
   ```
4. Cell 3 — train the LFM3 adapter (about 2 epochs, ~7.6k rows):
   ```bash
   !python train/train_lora.py \
     --model-id LiquidAI/LFM3-1.7B \
     --dataset-dir train/data \
     --output-dir /kaggle/working/beast-lora \
     --epochs 2 --max-length 1024 \
     --batch-size 1 --grad-accum 16
   ```
   Expected: ~6–9 GB VRAM with 4-bit weights, activation checkpointing, batch 1
   and grad accumulation 16; roughly 2–4 hours on a T4/P100 depending on
   throughput. If LFM3 custom code fails to load, rerun with
   `--model-id LiquidAI/LFM2.5-2.6B` or `LiquidAI/LFM2.5-1.2B-Instruct`.
5. Cell 4 — evaluate the adapter:
   ```bash
   !python train/eval_model.py --mode model --model-dir /kaggle/working/beast-lora \
     --base-model-id LiquidAI/LFM3-1.7B --limit 400
   ```
   The rules baseline needs no model:
   ```bash
   !python train/eval_model.py --mode baseline --limit 400
   ```
6. Download `/kaggle/working/beast-lora` (adapter + tokenizer) before the
   session ends; it is not in git.

## Data contracts

- `patterns.jsonl`: structured pattern + canonical `code`; one row per valid
  16-step pattern.
- `edit_pairs.jsonl`: `instruction`, `code_before`, `code_after`,
  `transform`, `split`.
- `grid_pairs.jsonl`: clean BEAST-GRID → code.
- `grid_pairs_noisy.jsonl`: corrupted BEAST-GRID → same clean code, with a
  `noise` object. Aggregate measured: ~9.7 % dropped hits and ~2.7 % ghost
  hits; per-grid targets are sampled from 5–15 % and 2–5 %.
- Split is a stable SHA-256 hash of the pattern id: 5 % `val`, 95 % `train`.

## Files

`beast_train/` has the shared generator, codegen, grid printer, noise and edit
transforms. The top-level scripts are the CLI entry points; `validate.mjs`
runs the real Strudel package (with jsdom) and is also used by the eval script.
