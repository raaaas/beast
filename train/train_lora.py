#!/usr/bin/env python3
"""LoRA SFT for LFM3-1.7B (4-bit) on BEAST edit and grid pairs.

Run on a 16 GB GPU (Kaggle T4/P100). The dry run touches no model weights and
is safe on CPU:

    python train/train_lora.py --dry-run

Fallback base models if LFM3 custom code is not supported by the installed
transformers: LiquidAI/LFM2.5-2.6B or LiquidAI/LFM2.5-1.2B-Instruct.
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Any

import torch
from datasets import Dataset
from peft import LoraConfig, prepare_model_for_kbit_training
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer

from beast_train.common import read_jsonl

SYSTEM_EDIT = (
    "You write Strudel live-coding patterns for techno. Reply with ONE code block containing the full new "
    "pattern and nothing else. One expression, no \"$:\", no comments, no semicolons. Keep the same instrument "
    "unless asked. Tempo {bpm} bpm, key {key}, group {group}."
)
SYSTEM_GRID = (
    "You convert BEAST-GRID text into one Strudel pattern for techno. Reply with ONE code block containing the "
    "full pattern and nothing else. One expression, no \"$:\", no comments, no semicolons. Keep the grid's "
    "tempo and key."
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-id", default="LiquidAI/LFM3-1.7B",
                        help="default LFM3-1.7B; fallback LiquidAI/LFM2.5-2.6B or LiquidAI/LFM2.5-1.2B-Instruct")
    parser.add_argument("--dataset-dir", type=Path, default=Path("train/data"))
    parser.add_argument("--output-dir", type=Path, default=Path("train/out/lfm3-beast-lora"))
    parser.add_argument("--tasks", default="edit,grid")
    parser.add_argument("--no-noisy", action="store_true", help="use clean grid pairs instead of noisy ones")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--epochs", type=float, default=2.0)
    parser.add_argument("--lr", type=float, default=2e-4)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accum", type=int, default=16)
    parser.add_argument("--max-length", type=int, default=1024)
    parser.add_argument("--lora-r", type=int, default=16)
    parser.add_argument("--lora-alpha", type=int, default=32)
    parser.add_argument("--seed", type=int, default=20261127)
    parser.add_argument("--no-4bit", action="store_true")
    parser.add_argument("--resume", default=None)
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args()


def messages_edit(row: dict[str, Any]) -> list[dict[str, str]]:
    system = SYSTEM_EDIT.format(bpm=row["bpm"], key=row["key"], group=row["group"])
    user = f"Current code:\n```\n{row['code_before']}\n```\nInstruction: {row['instruction']}"
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
        {"role": "assistant", "content": f"```\n{row['code_after']}\n```"},
    ]


def messages_grid(row: dict[str, Any]) -> list[dict[str, str]]:
    return [
        {"role": "system", "content": SYSTEM_GRID},
        {"role": "user", "content": row["grid"]},
        {"role": "assistant", "content": f"```\n{row['code']}\n```"},
    ]


def load_records(data_dir: Path, tasks: set[str], noisy: bool, limit: int, seed: int) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if "edit" in tasks:
        rows.extend({"kind": "edit", **row} for row in read_jsonl(data_dir / "edit_pairs.jsonl") if row["split"] == "train")
    if "grid" in tasks:
        name = "grid_pairs_noisy.jsonl" if noisy else "grid_pairs.jsonl"
        rows.extend({"kind": "grid", **row} for row in read_jsonl(data_dir / name) if row["split"] == "train")
    random.Random(seed).shuffle(rows)
    return rows[:limit] if limit else rows


def build_text(tokenizer: Any, row: dict[str, Any]) -> str:
    messages = messages_edit(row) if row["kind"] == "edit" else messages_grid(row)
    text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)
    if tokenizer.eos_token and not text.endswith(tokenizer.eos_token):
        text += tokenizer.eos_token
    return text


def training_args(args: argparse.Namespace, dry: bool = False) -> SFTConfig:
    return SFTConfig(
        output_dir=str(args.output_dir),
        num_train_epochs=args.epochs,
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        activation_checkpointing=True,
        activation_checkpointing_kwargs={"use_reentrant": False},
        learning_rate=args.lr,
        lr_scheduler_type="cosine",
        warmup_steps=20,
        logging_steps=10,
        save_strategy="epoch",
        save_total_limit=2,
        bf16=not dry,
        use_cpu=dry,
        packing=False,
        max_length=args.max_length,
        dataset_text_field="text",
        optim="paged_adamw_8bit",
        report_to=[],
        seed=args.seed,
    )


def lora_config(args: argparse.Namespace) -> LoraConfig:
    return LoraConfig(
        r=args.lora_r,
        lora_alpha=args.lora_alpha,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules="all-linear",
    )


def dry_run(args: argparse.Namespace, rows: list[dict[str, Any]]) -> None:
    training_args(args, dry=True)
    lora_config(args)
    chars = 0
    for row in rows:
        messages = messages_edit(row) if row["kind"] == "edit" else messages_grid(row)
        chars += sum(len(message["content"]) for message in messages)
    counts: dict[str, int] = {}
    for row in rows:
        counts[row["kind"]] = counts.get(row["kind"], 0) + 1
    sample = rows[0]
    print(json.dumps({
        "dry_run": True,
        "model_id": args.model_id,
        "fallback_models": ["LiquidAI/LFM2.5-2.6B", "LiquidAI/LFM2.5-1.2B-Instruct"],
        "rows": len(rows), "by_kind": counts,
        "estimated_tokens": round(chars / 4),
        "planned": {
            "epochs": args.epochs, "batch_size": args.batch_size, "grad_accum": args.grad_accum,
            "max_length": args.max_length, "lora_r": args.lora_r, "4bit": not args.no_4bit,
            "packing": False, "bf16": True,
        },
        "sample_messages": messages_edit(sample) if sample["kind"] == "edit" else messages_grid(sample),
    }, indent=2))


def main() -> None:
    args = parse_args()
    tasks = {task.strip() for task in args.tasks.split(",") if task.strip()}
    rows = load_records(args.dataset_dir, tasks, not args.no_noisy, args.limit, args.seed)
    if not rows:
        raise SystemExit("no training rows")
    if args.dry_run:
        dry_run(args, rows)
        return
    if not torch.cuda.is_available():
        raise SystemExit("a CUDA GPU is required for training; use --dry-run on CPU")

    tokenizer = AutoTokenizer.from_pretrained(args.model_id, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    dataset = Dataset.from_list([{"text": build_text(tokenizer, row)} for row in rows])

    quantization = None
    if not args.no_4bit:
        quantization = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=torch.bfloat16,
            bnb_4bit_use_double_quant=True,
        )
    model = AutoModelForCausalLM.from_pretrained(
        args.model_id,
        trust_remote_code=True,
        torch_dtype=torch.bfloat16,
        quantization_config=quantization,
        device_map="auto",
    )
    model.config.use_cache = False
    if quantization is not None:
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)

    trainer = SFTTrainer(
        model=model,
        args=training_args(args),
        train_dataset=dataset,
        processing_class=tokenizer,
        peft_config=lora_config(args),
    )
    trainer.train(resume_from_checkpoint=args.resume or None)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    trainer.save_model(str(args.output_dir))
    tokenizer.save_pretrained(str(args.output_dir))
    print(json.dumps({"saved": str(args.output_dir), "rows": len(rows), "model_id": args.model_id}))


if __name__ == "__main__":
    main()
