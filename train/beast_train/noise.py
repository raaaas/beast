"""Noise augmentation for BEAST-GRID pairs.

Real transcriptions drop hits, invent ghosts, shift notes and truncate holds.
This module corrupts a clean synthetic grid while the clean Strudel code stays
the training target. Rates are measured and written into the pair metadata.
"""

from __future__ import annotations

import random
from typing import Any

from .common import deep_copy
from .grid import NOTE_LANES

DRUM_LANES = ("K", "S", "H", "P")


def note_events(lane: str) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    index = 0
    while index < len(lane):
        char = lane[index]
        if char in ".-":
            index += 1
            continue
        start = index
        width = 2
        if index + 1 < len(lane) and lane[index + 1] in "#b":
            width = 3
        token = lane[index:index + width]
        index += width
        length = 1
        while index < len(lane) and lane[index] == "-":
            length += 1
            index += 1
        notes.append({"step": start, "token": token, "len": length})
    return notes


def render_note_lane(notes: list[dict[str, Any]], steps: int = 16) -> str:
    cells = ["."] * steps
    for note in sorted(notes, key=lambda item: item["step"]):
        step = int(note["step"])
        if step < 0 or step >= steps or cells[step] != ".":
            continue
        length = max(1, min(int(note["len"]), steps - step))
        cells[step] = str(note["token"])
        for index in range(step + 1, step + length):
            if cells[index] != ".":
                break
            cells[index] = "-"
    return "".join(cells)


def _event_count(doc: dict[str, Any]) -> int:
    total = 0
    for bar in doc["bars"]:
        for lane, value in bar.get("lanes", {}).items():
            total += len(note_events(value)) if lane in NOTE_LANES else value.count("x")
    return total


def _drum_cells(doc: dict[str, Any]) -> int:
    total = 0
    for bar in doc["bars"]:
        for lane, value in bar.get("lanes", {}).items():
            if lane in DRUM_LANES:
                total += len(value)
    return total


def _ensure_perc(doc: dict[str, Any]) -> None:
    lanes = doc["bars"][0].setdefault("lanes", {})
    if not any(lane in lanes for lane in DRUM_LANES):
        lanes["P"] = "." * doc["steps"]


def corrupt(
    doc: dict[str, Any],
    rng: random.Random,
    drop_range: tuple[float, float] = (0.05, 0.15),
    ghost_range: tuple[float, float] = (0.02, 0.05),
    shift_prob: float = 0.05,
    octave_prob: float = 0.04,
    merge_prob: float = 0.04,
    split_prob: float = 0.04,
) -> tuple[dict[str, Any], dict[str, Any]]:
    out = deep_copy(doc)
    drop_rate = rng.uniform(*drop_range)
    ghost_rate = rng.uniform(*ghost_range)
    before = _event_count(out)
    dropped = ghosts = shifted = octave_shifted = merged = split = 0
    remaining = before

    for bar in out["bars"]:
        lanes = bar.get("lanes", {})
        for lane, value in list(lanes.items()):
            if lane in NOTE_LANES:
                notes = note_events(value)
                survivors: list[dict[str, Any]] = []
                for note in notes:
                    if remaining > 1 and rng.random() < drop_rate:
                        dropped += 1
                        remaining -= 1
                        continue
                    survivors.append(note)
                lanes[lane] = render_note_lane(survivors, out["steps"])
            else:
                cells = list(value)
                for index, char in enumerate(cells):
                    if char == "x" and remaining > 1 and rng.random() < drop_rate:
                        cells[index] = "."
                        dropped += 1
                        remaining -= 1
                lanes[lane] = "".join(cells)

    _ensure_perc(out)
    drum_total = _drum_cells(out)
    for bar in out["bars"]:
        for lane, value in list(bar.get("lanes", {}).items()):
            if lane not in DRUM_LANES:
                continue
            cells = list(value)
            for index, char in enumerate(cells):
                if char == "." and rng.random() < ghost_rate:
                    cells[index] = "x"
                    ghosts += 1
            bar["lanes"][lane] = "".join(cells)

    for bar in out["bars"]:
        for lane, value in list(bar.get("lanes", {}).items()):
            if lane not in NOTE_LANES:
                continue
            notes = note_events(value)
            occupied = {note["step"] for note in notes}
            for note in notes:
                if rng.random() < shift_prob:
                    target = note["step"] + rng.choice((-1, 1))
                    if 0 <= target < out["steps"] and target not in occupied:
                        occupied.discard(note["step"])
                        occupied.add(target)
                        note["step"] = target
                        shifted += 1
                if rng.random() < octave_prob and str(note["token"])[-1].isdigit():
                    token = str(note["token"])
                    octave = max(0, min(7, int(token[-1]) + rng.choice((-1, 1))))
                    note["token"] = f"{token[:-1]}{octave}"
                    octave_shifted += 1
            notes.sort(key=lambda item: item["step"])
            occupied = {note["step"] for note in notes}
            for note in notes:
                end = note["step"] + note["len"]
                if rng.random() < merge_prob and end < out["steps"] and end not in occupied:
                    note["len"] += 1
                    occupied.add(end)
                    merged += 1
            notes = [note for note in notes if note["len"] > 0]
            for note in notes:
                if note["len"] >= 2 and rng.random() < split_prob:
                    note["len"] -= 1
                    split += 1
            bar["lanes"][lane] = render_note_lane(notes, out["steps"])

    after = _event_count(out)
    stats = {
        "drop_target": round(drop_rate, 4),
        "ghost_target": round(ghost_rate, 4),
        "drop_rate": round(dropped / before, 4) if before else 0.0,
        "ghost_rate": round(ghosts / drum_total, 4) if drum_total else 0.0,
        "events_before": before,
        "events_after": after,
        "drum_cells": drum_total,
        "dropped": dropped,
        "ghosts": ghosts,
        "shifted": shifted,
        "octave_shifted": octave_shifted,
        "merged": merged,
        "split": split,
    }
    return out, stats
