#!/usr/bin/env python3
"""Evaluate a LoRA adapter, an OpenAI-compatible endpoint, or the rules baseline.

The Node validator is the source of truth for valid-rate and playable-rate.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from eval_rules import baseline
from beast_train.common import read_jsonl, write_jsonl

TRAIN = Path(__file__).resolve().parent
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


def load_rows(data_dir: Path, split: str, limit: int) -> list[dict[str, Any]]:
    edits = [{**row, "kind": "edit"} for row in read_jsonl(data_dir / "edit_pairs.jsonl") if row["split"] == split]
    grids = [{**row, "kind": "grid"} for row in read_jsonl(data_dir / "grid_pairs_noisy.jsonl") if row["split"] == split]
    half = max(1, limit // 2)
    rows = edits[:half] + grids[:max(1, limit - half)]
    return rows[:limit]


def messages_for(row: dict[str, Any]) -> list[dict[str, str]]:
    if row["kind"] == "grid":
        return [{"role": "system", "content": SYSTEM_GRID}, {"role": "user", "content": row["grid"]}]
    system = SYSTEM_EDIT.format(bpm=row["bpm"], key=row["key"], group=row["group"])
    user = f"Current code:\n```\n{row['code_before']}\n```\nInstruction: {row['instruction']}"
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def extract_code(text: str) -> str:
    match = re.search(r"```(?:strudel|js|javascript)?\s*\n?(.*?)```", text, re.S)
    return (match.group(1) if match else text).strip()


def endpoint_predict(endpoint: str, model: str, row: dict[str, Any], key_env: str, max_tokens: int) -> str:
    import urllib.request

    body = json.dumps({
        "model": model, "messages": messages_for(row), "temperature": 0.2, "max_tokens": max_tokens,
    }).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    key = os.environ.get(key_env)
    if key:
        headers["Authorization"] = f"Bearer {key}"
    request = urllib.request.Request(endpoint.rstrip("/") + "/chat/completions", data=body, headers=headers)
    with urllib.request.urlopen(request, timeout=120) as response:
        payload = json.loads(response.read().decode("utf-8"))
    return extract_code(payload["choices"][0]["message"]["content"])


def model_predictor(args: argparse.Namespace):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(args.model_dir, trust_remote_code=True)
    model = AutoModelForCausalLM.from_pretrained(
        args.model_dir, trust_remote_code=True, torch_dtype=torch.bfloat16, device_map="auto",
    )
    if (Path(args.model_dir) / "adapter_config.json").exists():
        from peft import PeftModel

        base = AutoModelForCausalLM.from_pretrained(
            args.base_model_id, trust_remote_code=True, torch_dtype=torch.bfloat16, device_map="auto",
        )
        model = PeftModel.from_pretrained(base, args.model_dir)
    model.eval()

    def predict(row: dict[str, Any]) -> str:
        prompt = tokenizer.apply_chat_template(messages_for(row), tokenize=False, add_generation_prompt=True)
        inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
        with torch.no_grad():
            output = model.generate(**inputs, max_new_tokens=args.max_tokens, do_sample=False)
        return extract_code(tokenizer.decode(output[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True))

    return predict


def run_validator(rows: list[dict[str, Any]], field: str) -> dict[str, dict[str, Any]]:
    with tempfile.TemporaryDirectory() as directory:
        source = Path(directory) / "in.jsonl"
        target = Path(directory) / "out.jsonl"
        write_jsonl(source, rows)
        subprocess.run(
            ["node", str(TRAIN / "validate.mjs"), "--in", str(source), "--out", str(target),
             "--field", field, "--annotate", "--quiet"],
            check=True,
        )
        return {row["id"]: row for row in read_jsonl(target)}


def scales(code: str) -> list[str]:
    return re.findall(r'\.scale\("([^"]+)"\)', code)


def lpf_values(code: str) -> list[int]:
    return [int(value) for value in re.findall(r"\.lpf\((\d+)\)", code)]


def sample_names(code: str) -> list[str]:
    return re.findall(r'(?:s|sound)\("([^"]+)"\)', code)


def instruction_ok(transform: str, before: str, after: str, events: int, before_events: int) -> bool:
    if transform == "add_hats":
        return any(name in ("hh", "oh") for name in sample_names(after)) and events > before_events
    if transform == "double_time":
        return ".fast(2)" in after or (before_events > 0 and events >= before_events * 1.5)
    if transform == "darker_filter":
        after_lpf, before_lpf = lpf_values(after), lpf_values(before)
        return (after_lpf and (not before_lpf or min(after_lpf) < min(before_lpf))) or "cutoff" in after
    if transform == "more_sparse":
        return events < before_events or ".degradeBy" in after
    if transform == "change_scale":
        return bool(scales(after)) and scales(after) != scales(before)
    if transform == "swap_sample":
        return bool(sample_names(after)) and sample_names(after)[0] != sample_names(before)[0]
    if transform == "add_accent":
        return after.count('.gain("') > before.count('.gain("')
    if transform == "swing_on":
        return ".swingBy(" in after
    if transform == "swing_off":
        return ".swingBy(" not in after
    if transform == "swap_wave":
        return sample_names(after) != sample_names(before)
    if transform == "transpose_octave":
        return bool(scales(after)) and scales(after) != scales(before)
    return False


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=Path("train/data"))
    parser.add_argument("--split", default="val")
    parser.add_argument("--limit", type=int, default=400)
    parser.add_argument("--mode", choices=["baseline", "endpoint", "model"], default="baseline")
    parser.add_argument("--endpoint", default="http://127.0.0.1:8080/v1")
    parser.add_argument("--model", default="beast-lora")
    parser.add_argument("--key-env", default="BEAST_API_KEY")
    parser.add_argument("--model-dir")
    parser.add_argument("--base-model-id", default="LiquidAI/LFM3-1.7B")
    parser.add_argument("--max-tokens", type=int, default=220)
    parser.add_argument("--out", type=Path, default=Path("train/eval_report.json"))
    args = parser.parse_args()

    rows = load_rows(args.data_dir, args.split, args.limit)
    if not rows:
        raise SystemExit("no validation rows")
    if args.mode == "baseline":
        predict = lambda row: baseline(row)
    elif args.mode == "endpoint":
        predict = lambda row: endpoint_predict(args.endpoint, args.model, row, args.key_env, args.max_tokens)
    else:
        if not args.model_dir:
            raise SystemExit("--model-dir is required for --mode model")
        predict = model_predictor(args)

    candidates = []
    for row in rows:
        code = predict(row)
        candidates.append({
            "id": row["id"], "kind": row["kind"], "group": row["group"],
            "transform": row.get("transform"), "split": row["split"],
            "instruction": row["instruction"], "code_before": row.get("code_before"),
            "grid": row.get("grid"), "code_hat": code,
        })
    checked = run_validator(candidates, "code_hat")
    before_rows = [
        {"id": row["id"], "code": row.get("code_before", "")}
        for row in candidates if row["kind"] == "edit"
    ]
    before_checked = run_validator(before_rows, "code") if before_rows else {}

    total = len(candidates)
    valid_rows = [row for row in checked.values() if row.get("_valid")]
    playable = [row for row in valid_rows if (row.get("_events") or 0) >= 1]
    by_kind: dict[str, dict[str, int]] = {}
    checks: dict[str, dict[str, int]] = {}
    samples: dict[str, list[dict[str, Any]]] = {"edit": [], "grid": []}
    for candidate in candidates:
        result = checked[candidate["id"]]
        bucket = by_kind.setdefault(candidate["kind"], {"rows": 0, "valid": 0, "playable": 0})
        bucket["rows"] += 1
        bucket["valid"] += int(bool(result.get("_valid")))
        bucket["playable"] += int(bool(result.get("_valid")) and (result.get("_events") or 0) >= 1)
        if candidate["kind"] == "edit":
            transform = candidate["transform"]
            stats = checks.setdefault(transform, {"checked": 0, "passed": 0})
            stats["checked"] += 1
            before_events = int((before_checked.get(candidate["id"]) or {}).get("_events") or 0)
            if result.get("_valid") and instruction_ok(
                transform, candidate["code_before"], candidate["code_hat"], int(result.get("_events") or 0),
                before_events,
            ):
                stats["passed"] += 1
        if len(samples[candidate["kind"]]) < 5:
            samples[candidate["kind"]].append({
                **candidate, "valid": bool(result.get("_valid")), "events": result.get("_events"),
            })

    report = {
        "mode": args.mode, "split": args.split, "rows": total,
        "valid": len(valid_rows), "valid_rate": round(len(valid_rows) / total, 4),
        "playable": len(playable), "playable_rate": round(len(playable) / total, 4),
        "by_kind": by_kind,
        "instruction_checks": {
            name: {**stats, "rate": round(stats["passed"] / stats["checked"], 4) if stats["checked"] else 0}
            for name, stats in sorted(checks.items())
        },
        "samples": samples,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
