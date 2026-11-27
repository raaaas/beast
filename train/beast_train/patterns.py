"""Random but musical structured Strudel patterns for techno and psytrance.

The structured form is the source of truth. Strudel code and BEAST-GRID text
are deterministic projections (see codegen.py and grid.py).
"""

from __future__ import annotations

import random
from typing import Any

from .common import (
    FX_SAMPLES,
    HAT_SAMPLES,
    PERC_SAMPLES,
    ROOTS,
    SNARE_SAMPLES,
    STEPS,
    WAVES,
    stable_split,
)

TECHNO_BPMS = (124, 126, 128, 130, 132, 134, 136)
PSY_BPMS = (138, 140, 142, 144, 145, 146, 148)


def empty(steps: int = STEPS) -> list[int]:
    return [0] * steps


def put(hits: list[int], indices: list[int], value: int = 1) -> None:
    for index in indices:
        if 0 <= index < len(hits):
            hits[index] = value


def choose_scale(rng: random.Random, genre: str) -> str:
    if genre == "psytrance":
        return rng.choices(
            ["phrygian", "harmonic minor", "double harmonic", "minor"],
            weights=[4, 3, 2, 1],
        )[0]
    return rng.choices(["minor", "dorian", "phrygian"], weights=[6, 2, 2])[0]


def drums(rng: random.Random, genre: str) -> dict[str, Any]:
    kick = empty()
    put(kick, [0, 4, 8, 12], 2 if genre == "psytrance" else 1)
    if rng.random() < 0.35:
        put(kick, [14], 1)
    snare = empty()
    put(snare, [4, 12], 2 if rng.random() < 0.4 else 1)
    if rng.random() < 0.25:
        put(snare, [15], 1)

    hat = empty()
    if genre == "psytrance" or rng.random() < 0.45:
        positions = list(range(16))
        weight = 0.72
    else:
        positions = [2, 6, 10, 14]
        weight = 0.9
    for step in positions:
        if rng.random() < weight and hat[step] == 0:
            hat[step] = 2 if step % 4 == 2 and rng.random() < 0.3 else 1
    if rng.random() < 0.5:
        put(hat, [2, 6, 10, 14], 1)

    lanes = [
        {"lane": "K", "sample": "sbd", "hits": kick},
        {"lane": "S", "sample": rng.choice(SNARE_SAMPLES), "hits": snare},
        {"lane": "H", "sample": rng.choice(HAT_SAMPLES), "hits": hat},
    ]
    if rng.random() < 0.45:
        perc = empty()
        for step in rng.sample([2, 3, 6, 7, 10, 11, 14, 15], rng.randint(1, 3)):
            perc[step] = 1
        lanes.append({"lane": "P", "sample": rng.choice(PERC_SAMPLES), "hits": perc})
    swing = rng.choice([0.0, 0.0, 0.06, 0.08, 0.12, 0.18])
    return {"swing": swing, "time_mult": 1, "lpf": None, "lanes": lanes}


def bass_notes(rng: random.Random, genre: str) -> list[dict[str, int]]:
    notes: list[dict[str, int]] = []
    if genre == "psytrance":
        candidates = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15]
        if rng.random() < 0.4:
            notes.append({"step": 0, "degree": 0, "len": 1})
        for step in candidates:
            if rng.random() < 0.9:
                degree = 0 if rng.random() < 0.82 else rng.choice([5, 7])
                notes.append({"step": step, "degree": degree, "len": 1})
    else:
        for step in range(16):
            on_grid = step % 4 == 0
            if rng.random() < (0.92 if on_grid else 0.52):
                degree = rng.choices([0, 2, 3, 5, 7], weights=[7, 1, 2, 2, 1])[0]
                notes.append({"step": step, "degree": degree, "len": 1})
    if len(notes) < 4:
        for step in (0, 2, 6, 8, 12):
            if all(note["step"] != step for note in notes):
                notes.append({"step": step, "degree": 0, "len": 1})
    notes.sort(key=lambda note: note["step"])
    return notes


def synth_notes(rng: random.Random) -> tuple[list[dict[str, int]], dict[str, Any]]:
    kind = rng.choices(["stab", "pad", "arp"], weights=[5, 3, 2])[0]
    if kind == "pad":
        notes = [{"step": 0, "degree": rng.choice([0, 3, 4]), "len": 16}]
        synth = {
            "wave": rng.choice(["sawtooth", "triangle"]),
            "cutoff": rng.randint(700, 1800),
            "resonance": rng.randint(2, 8),
            "envMod": rng.choice([0.1, 0.2, 0.3]),
            "decay": rng.choice([0.5, 0.8, 1.2]),
            "distort": 0.05,
            "gain": 0.62,
        }
    else:
        if kind == "stab":
            steps = [2, 6, 10, 14]
            if rng.random() < 0.4:
                steps = [3, 7, 11, 15]
        else:
            steps = list(range(0, 16, 2)) if rng.random() < 0.5 else list(range(0, 16))
        degrees = [0, 2, 4, 7, 9]
        notes = []
        for step in steps:
            if rng.random() < (0.85 if kind == "stab" else 0.7):
                notes.append({
                    "step": step,
                    "degree": rng.choice(degrees),
                    "len": rng.choice([1, 1, 2]) if kind == "stab" else 1,
                })
        synth = {
            "wave": rng.choice(WAVES),
            "cutoff": rng.randint(900, 2600),
            "resonance": rng.randint(4, 14),
            "envMod": rng.choice([0.25, 0.4, 0.55]),
            "decay": rng.choice([0.08, 0.12, 0.18]),
            "distort": rng.choice([0.0, 0.08, 0.16]),
            "gain": 0.7,
        }
    return notes, synth


def sample_pattern(rng: random.Random) -> dict[str, Any]:
    hits = empty()
    positions = rng.sample([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15], rng.randint(1, 5))
    for step in positions:
        hits[step] = 2 if rng.random() < 0.2 else 1
    return {
        "lane": "P",
        "sample": rng.choice(PERC_SAMPLES),
        "hits": hits,
        "swing": rng.choice([0.0, 0.0, 0.08, 0.12]),
        "time_mult": 1,
        "lpf": None,
    }


def fx_pattern(rng: random.Random, genre: str) -> dict[str, Any]:
    kind = rng.choices(["sweep", "stutter", "riser"], weights=[4, 3, 2])[0]
    hits = empty()
    if kind == "stutter":
        step_size = rng.choice([1, 1, 2])
        for step in range(0, 16, step_size):
            hits[step] = 1
    elif kind == "riser":
        for step in range(0, 16, 2):
            hits[step] = 1
    else:
        for step in rng.sample([0, 2, 4, 6, 8, 10, 12, 14], rng.randint(3, 6)):
            hits[step] = 1
    return {
        "kind": kind,
        "sample": rng.choice(FX_SAMPLES),
        "hits": hits,
        "lpf_low": rng.choice([250, 400, 600]),
        "lpf_high": rng.choice([3000, 5000, 8000]),
        "swing": rng.choice([0.0, 0.0, 0.06, 0.12]),
        "time_mult": 1,
        "lpf": None,
        "genre": genre,
    }


def make_pattern(index: int, rng: random.Random) -> dict[str, Any]:
    genre = "psytrance" if rng.random() < 0.45 else "techno"
    group = rng.choices(
        ["drums", "bass", "synth", "sample", "fx"],
        weights=[38, 22, 18, 11, 11],
    )[0]
    root = rng.choice(ROOTS)
    scale = choose_scale(rng, genre)
    pattern: dict[str, Any] = {
        "id": f"pat-{index:06d}",
        "group": group,
        "genre": genre,
        "bpm": rng.choice(PSY_BPMS if genre == "psytrance" else TECHNO_BPMS),
        "steps": STEPS,
        "bars": 1,
        "root": root,
        "scale": scale,
        "key": f"{root}m",
    }
    if group == "drums":
        params = drums(rng, genre)
    elif group == "bass":
        params = {
            "octave": rng.choice([1, 1, 1, 2]),
            "notes": bass_notes(rng, genre),
            "synth": {
                "wave": rng.choice(["sawtooth", "sawtooth", "square"]),
                "cutoff": rng.randint(450, 1100),
                "resonance": rng.randint(7, 16),
                "envMod": rng.choice([0.3, 0.45, 0.6]),
                "decay": rng.choice([0.06, 0.09, 0.12]),
                "distort": rng.choice([0.08, 0.15, 0.25]),
                "gain": 0.78,
            },
            "time_mult": 1,
            "lpf": None,
        }
    elif group == "synth":
        notes, synth = synth_notes(rng)
        params = {
            "octave": rng.choice([3, 3, 4]),
            "notes": notes,
            "synth": synth,
            "kind": "stab" if len(notes) > 1 else "pad",
            "time_mult": 1,
            "lpf": None,
        }
    elif group == "sample":
        params = sample_pattern(rng)
    else:
        params = fx_pattern(rng, genre)
    pattern["params"] = params
    pattern["split"] = stable_split(pattern["id"])
    return pattern


def generate(index: int, seed: int) -> dict[str, Any]:
    rng = random.Random((seed * 1_000_003) ^ index)
    return make_pattern(index, rng)
