"""Pytest checks for the M7 pattern/data factory."""

from __future__ import annotations

import json
import random
import sys
from collections import Counter
from pathlib import Path

import pytest

TRAIN = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TRAIN))

from beast_train.codegen import to_code  # noqa: E402
from beast_train.common import read_jsonl  # noqa: E402
from beast_train.grid import load_vectors, parse_grid, print_grid, render_pattern  # noqa: E402
from beast_train.noise import corrupt  # noqa: E402
from beast_train.patterns import generate  # noqa: E402
from beast_train.transforms import apply_transform, choose_transform  # noqa: E402

SEED = 20261127
DATA = TRAIN / "data"


def pattern_of(group: str) -> dict:
    for index in range(5000):
        pattern = generate(index, SEED)
        if pattern["group"] == group:
            return pattern
    raise AssertionError(f"no {group} pattern")


def event_count(pattern: dict) -> int:
    params = pattern["params"]
    if pattern["group"] == "drums":
        return sum(sum(1 for hit in lane["hits"] if hit) for lane in params["lanes"])
    if pattern["group"] in ("bass", "synth"):
        return len(params["notes"])
    return sum(1 for hit in params["hits"] if hit)


def test_generator_is_seeded_and_structured() -> None:
    first = generate(1234, SEED)
    second = generate(1234, SEED)
    assert first == second
    assert to_code(first) == to_code(second)
    assert to_code(generate(1234, SEED + 1)) != to_code(first)
    assert first["steps"] == 16 and first["bars"] == 1
    assert first["split"] in ("train", "val")


def test_add_hats_actually_adds_hat_hits() -> None:
    pattern = pattern_of("drums")
    params = pattern["params"]
    before = event_count(pattern)
    changed = apply_transform(pattern, "add_hats", random.Random(1))
    assert changed is not None and event_count(changed) > before
    hat = next(lane for lane in changed["params"]["lanes"] if lane["lane"] == "H")
    assert any(hit for hit in hat["hits"])
    assert 's("hh")' in to_code(changed)


def test_transforms_promise_their_change() -> None:
    drums = pattern_of("drums")
    mono = pattern_of("bass")
    sample = pattern_of("sample")

    fast = apply_transform(drums, "double_time", random.Random(2))
    assert fast is not None and fast["params"]["time_mult"] == 2
    assert ".fast(2)" in to_code(fast)

    dark = apply_transform(mono, "darker_filter", random.Random(3))
    assert dark is not None and dark["params"]["synth"]["cutoff"] < mono["params"]["synth"]["cutoff"]
    assert dark["params"]["synth"]["cutoff"] != mono["params"]["synth"]["cutoff"]

    sparse = apply_transform(drums, "more_sparse", random.Random(4))
    assert sparse is not None and event_count(sparse) < event_count(drums)

    scale = apply_transform(mono, "change_scale", random.Random(5))
    assert scale is not None and scale["scale"] != mono["scale"]
    assert scale["params"]["notes"] and len(scale["params"]["notes"]) >= 1

    swapped = apply_transform(drums, "swap_sample", random.Random(6))
    assert swapped is not None
    assert [lane["sample"] for lane in swapped["params"]["lanes"]] != [
        lane["sample"] for lane in drums["params"]["lanes"]
    ]

    accent = apply_transform(drums, "add_accent", random.Random(7))
    assert accent is not None
    assert sum(1 for lane in accent["params"]["lanes"] for hit in lane["hits"] if hit == 2) > sum(
        1 for lane in drums["params"]["lanes"] for hit in lane["hits"] if hit == 2
    )
    assert '.gain("' in to_code(accent)

    swung = apply_transform(sample, "swing_on", random.Random(8))
    assert swung is not None and ".swingBy(" in to_code(swung)
    straight = apply_transform(swung, "swing_off", random.Random(8))
    assert straight is not None and ".swingBy(" not in to_code(straight)

    wave = apply_transform(mono, "swap_wave", random.Random(9))
    assert wave is not None and wave["params"]["synth"]["wave"] != mono["params"]["synth"]["wave"]

    octave = apply_transform(mono, "transpose_octave", random.Random(10))
    assert octave is None or octave["params"]["octave"] != mono["params"]["octave"]


def test_choose_transform_always_returns_a_real_change() -> None:
    for index in range(100):
        pattern = generate(index, SEED)
        picked = choose_transform(pattern, random.Random(index))
        if picked is None:
            continue
        name, changed = picked
        assert name
        assert to_code(changed) != to_code(pattern)


def test_grid_printer_matches_shared_vectors() -> None:
    vectors = load_vectors(TRAIN.parent / "testdata" / "grid-vectors.json")
    assert len(vectors) >= 4
    for vector in vectors:
        parsed = parse_grid(vector["grid_text"])
        assert parsed == vector["expected_json"], vector["name"]
        canonical = print_grid(parsed)
        assert parse_grid(canonical) == vector["expected_json"], vector["name"]
        assert canonical.startswith("#BEAST-GRID v1 bpm=")
    assert print_grid(parse_grid(vectors[1]["grid_text"])) == (
        "#BEAST-GRID v1 bpm=128 key=Am steps=16\n"
        "bar 1\nK: x...x...x...x...\nS: ....x.......x...\nbar 2 = bar 1\n"
    )


def test_render_pattern_maps_lanes_and_holds() -> None:
    drums = pattern_of("drums")
    doc = render_pattern(drums)
    parsed = parse_grid(print_grid(doc))
    assert parsed == doc
    for lane in drums["params"]["lanes"]:
        assert lane["lane"] in doc["bars"][0]["lanes"]

    mono = pattern_of("bass")
    mono["params"]["notes"] = [{"step": 0, "degree": 0, "len": 4}]
    lane = render_pattern(mono)["bars"][0]["lanes"]["B"]
    import re

    assert re.match(r"^[a-g][#b]?[0-9]---", lane)
    assert len(lane) >= 16


def test_noise_corrupts_within_documented_aggregate_rates() -> None:
    drops = ghosts = before = cells = 0
    rng = random.Random(SEED)
    for index in range(300):
        pattern = generate(index, SEED)
        clean = render_pattern(pattern)
        noisy, stats = corrupt(clean, rng)
        assert parse_grid(print_grid(noisy)) == noisy
        drops += stats["dropped"]
        ghosts += stats["ghosts"]
        before += stats["events_before"]
        cells += stats["drum_cells"]
        assert stats["events_after"] >= 1
        assert 0.05 <= stats["drop_target"] <= 0.15
        assert 0.02 <= stats["ghost_target"] <= 0.05
    assert 0.05 <= drops / before <= 0.15
    assert 0.02 <= ghosts / cells <= 0.05


@pytest.mark.skipif(not (DATA / "patterns.jsonl").exists(), reason="run train/build_dataset.sh")
def test_committed_dataset_schema_and_counts() -> None:
    patterns = list(read_jsonl(DATA / "patterns.jsonl"))
    edits = list(read_jsonl(DATA / "edit_pairs.jsonl"))
    grids = list(read_jsonl(DATA / "grid_pairs.jsonl"))
    noisy = list(read_jsonl(DATA / "grid_pairs_noisy.jsonl"))
    assert len(patterns) >= 3000
    assert len(edits) >= 3000
    assert len(grids) >= 3000
    assert len(noisy) >= 3000
    assert len({row["id"] for row in patterns}) == len(patterns)
    assert Counter(row["split"] for row in patterns)["val"] > 0
    for row in patterns:
        assert row["split"] in ("train", "val")
        assert row["group"] in ("drums", "bass", "synth", "sample", "fx")
        assert row["code"]
        assert row["key"].endswith("m")
    for row in edits:
        assert row["code_before"] != row["code_after"]
        assert row["transform"] in {
            "add_hats", "double_time", "darker_filter", "more_sparse", "change_scale",
            "swap_sample", "add_accent", "swing_on", "swing_off", "swap_wave", "transpose_octave",
        }
        assert row["instruction"]
    for row in grids:
        assert row["grid"].startswith("#BEAST-GRID v1 ")
        assert parse_grid(row["grid"])["bars"]
    drops = ghosts = before = cells = 0
    for row in noisy:
        assert parse_grid(row["grid"])["bars"]
        drops += row["noise"]["dropped"]
        ghosts += row["noise"]["ghosts"]
        before += row["noise"]["events_before"]
        cells += row["noise"]["drum_cells"]
    assert 0.05 <= drops / before <= 0.15
    assert 0.02 <= ghosts / cells <= 0.05
