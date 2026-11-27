"""Programmatic edit transforms and natural-language instruction templates."""

from __future__ import annotations

import random
from typing import Any, Callable

from .common import PERC_SAMPLES, WAVES, deep_copy
from .patterns import empty

Transform = Callable[[dict[str, Any], random.Random], dict[str, Any] | None]

INSTRUCTIONS: dict[str, tuple[str, ...]] = {
    "add_hats": ("add offbeat hats", "give it more hats", "make the hats busier", "add a hat layer"),
    "double_time": ("double time", "play it twice as fast", "make it double-time", "speed it up to double time"),
    "darker_filter": ("make the filter darker", "close the filter a little", "make it more muffled", "take some brightness off"),
    "more_sparse": ("make it more sparse", "strip some hits out", "leave more space", "thin the pattern out"),
    "change_scale": ("change the scale", "move it to a different scale", "try another scale", "use a darker scale"),
    "swap_sample": ("swap the sample", "use a different drum sample", "change the percussion sound", "pick another one-shot"),
    "add_accent": ("add some accents", "accent a few hits", "make some hits stronger", "put accents on the offbeats"),
    "swing_on": ("add swing", "swing the groove", "make it shuffle", "give it some swing"),
    "swing_off": ("remove the swing", "straighten the groove", "take the swing out", "make it straight"),
    "swap_wave": ("use a square wave", "change the oscillator", "try a different waveform", "swap the synth wave"),
    "transpose_octave": ("move it up an octave", "drop it down an octave", "change the octave", "shift it an octave"),
}


def pick_instruction(name: str, rng: random.Random) -> str:
    return rng.choice(INSTRUCTIONS[name])


def _lane(pattern: dict[str, Any], name: str) -> dict[str, Any] | None:
    return next((lane for lane in pattern["params"].get("lanes", []) if lane["lane"] == name), None)


def _total_hits(pattern: dict[str, Any]) -> int:
    return sum(sum(1 for hit in lane["hits"] if hit) for lane in pattern["params"].get("lanes", []))


def _add_hats(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] != "drums":
        return None
    out = deep_copy(pattern)
    lane = _lane(out, "H")
    if lane is None:
        lane = {"lane": "H", "sample": "hh", "hits": empty()}
        out["params"]["lanes"].append(lane)
    candidates = [step for step in (2, 6, 10, 14, 1, 3, 5, 7, 9, 11, 13, 15) if lane["hits"][step] == 0]
    if not candidates:
        candidates = [step for step in range(16) if lane["hits"][step] == 0]
    if not candidates:
        return None
    for step in rng.sample(candidates, min(len(candidates), rng.randint(2, 4))):
        lane["hits"][step] = 2 if rng.random() < 0.2 else 1
    return out


def _double_time(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    out = deep_copy(pattern)
    mult = int(out["params"].get("time_mult", 1) or 1)
    out["params"]["time_mult"] = min(4, mult * 2)
    return out


def _darker_filter(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    out = deep_copy(pattern)
    if out["group"] in ("bass", "synth"):
        synth = out["params"]["synth"]
        synth["cutoff"] = max(180, int(synth["cutoff"] * rng.choice([0.35, 0.45, 0.55])))
    else:
        current = out["params"].get("lpf") or 20000
        out["params"]["lpf"] = min(int(current), rng.choice([500, 650, 800, 1000]))
    return out


def _more_sparse(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    out = deep_copy(pattern)
    group = out["group"]
    if group == "drums":
        total = _total_hits(out)
        removed = 0
        for lane in out["params"]["lanes"]:
            for step, hit in enumerate(lane["hits"]):
                if hit and total - removed > 1 and rng.random() < 0.45:
                    lane["hits"][step] = 0
                    removed += 1
        return out if removed else None
    if group in ("bass", "synth"):
        notes = out["params"]["notes"]
        if len(notes) < 2:
            return None
        keep = [note for note in notes if rng.random() >= 0.45]
        out["params"]["notes"] = keep or notes[:1]
        return out if len(out["params"]["notes"]) < len(notes) else None
    hits = out["params"]["hits"]
    if sum(1 for hit in hits if hit) < 2:
        return None
    removed = 0
    for step, hit in enumerate(hits):
        if hit and sum(1 for value in hits if value) - removed > 1 and rng.random() < 0.45:
            hits[step] = 0
            removed += 1
    return out if removed else None


def _change_scale(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] not in ("bass", "synth"):
        return None
    out = deep_copy(pattern)
    choices = [scale for scale in ("minor", "dorian", "phrygian", "harmonic minor", "double harmonic") if scale != out["scale"]]
    out["scale"] = rng.choice(choices)
    return out


def _swap_sample(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    out = deep_copy(pattern)
    group = out["group"]
    if group == "drums":
        lanes = [lane for lane in out["params"]["lanes"] if lane["lane"] in ("S", "H", "P")]
        if not lanes:
            return None
        lane = rng.choice(lanes)
        pool = [sample for sample in (PERC_SAMPLES + ("cp", "sd", "hh", "oh")) if sample != lane["sample"]]
        lane["sample"] = rng.choice(pool)
        return out
    if group in ("sample", "fx"):
        pool = [sample for sample in (PERC_SAMPLES + ("white", "pink", "brown", "hh", "oh")) if sample != out["params"]["sample"]]
        out["params"]["sample"] = rng.choice(pool)
        return out
    return None


def _add_accent(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    out = deep_copy(pattern)
    group = out["group"]
    if group == "drums":
        lanes = [lane for lane in out["params"]["lanes"] if any(hit == 1 for hit in lane["hits"])]
        if not lanes:
            return None
        lane = rng.choice(lanes)
        ones = [step for step, hit in enumerate(lane["hits"]) if hit == 1]
        for step in rng.sample(ones, min(len(ones), rng.randint(1, 3))):
            lane["hits"][step] = 2
        return out
    if group in ("sample", "fx"):
        hits = out["params"]["hits"]
        ones = [step for step, hit in enumerate(hits) if hit == 1]
        if not ones:
            return None
        for step in rng.sample(ones, min(len(ones), rng.randint(1, 2))):
            hits[step] = 2
        return out
    return None


def _swing_on(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] not in ("drums", "sample", "fx"):
        return None
    out = deep_copy(pattern)
    out["params"]["swing"] = rng.choice([0.1, 0.12, 0.16, 0.2])
    return out


def _swing_off(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] not in ("drums", "sample", "fx"):
        return None
    if float(pattern["params"].get("swing", 0)) <= 0.001:
        return None
    out = deep_copy(pattern)
    out["params"]["swing"] = 0.0
    return out


def _swap_wave(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] not in ("bass", "synth"):
        return None
    out = deep_copy(pattern)
    wave = out["params"]["synth"]["wave"]
    out["params"]["synth"]["wave"] = rng.choice([item for item in WAVES if item != wave])
    return out


def _transpose_octave(pattern: dict[str, Any], rng: random.Random) -> dict[str, Any] | None:
    if pattern["group"] not in ("bass", "synth"):
        return None
    out = deep_copy(pattern)
    octave = out["params"]["octave"]
    out["params"]["octave"] = max(1, min(5, octave + rng.choice((-1, 1))))
    return out if out["params"]["octave"] != octave else None


TRANSFORMS: dict[str, Transform] = {
    "add_hats": _add_hats,
    "double_time": _double_time,
    "darker_filter": _darker_filter,
    "more_sparse": _more_sparse,
    "change_scale": _change_scale,
    "swap_sample": _swap_sample,
    "add_accent": _add_accent,
    "swing_on": _swing_on,
    "swing_off": _swing_off,
    "swap_wave": _swap_wave,
    "transpose_octave": _transpose_octave,
}

def apply_transform(pattern: dict[str, Any], name: str, rng: random.Random) -> dict[str, Any] | None:
    transform = TRANSFORMS.get(name)
    return transform(pattern, rng) if transform else None


def choose_transform(pattern: dict[str, Any], rng: random.Random, exclude: set[str] | None = None) -> tuple[str, dict[str, Any]] | None:
    exclude = exclude or set()
    names = [name for name in TRANSFORMS if name not in exclude]
    order = rng.sample(names, min(len(names), 8))
    for name in order:
        result = apply_transform(pattern, name, rng)
        if result is not None:
            return name, result
    return None
