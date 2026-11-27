"""Shared helpers for the BEAST M7 data factory."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Iterable, Iterator

ROOTS = ("A", "C", "D", "E", "F", "F#", "G", "A#", "C#")
SCALES: dict[str, tuple[int, ...]] = {
    "minor": (0, 2, 3, 5, 7, 8, 10),
    "dorian": (0, 2, 3, 5, 7, 9, 10),
    "phrygian": (0, 1, 3, 5, 7, 8, 10),
    "harmonic minor": (0, 2, 3, 5, 7, 8, 11),
    "double harmonic": (0, 1, 4, 5, 7, 8, 11),
}
PITCH_CLASS = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}
SHARP_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
STEPS = 16

KICK_SAMPLES = ("sbd",)
SNARE_SAMPLES = ("cp", "sd")
HAT_SAMPLES = ("hh", "oh")
PERC_SAMPLES = ("rim", "cb", "lt", "mt", "ht", "rd", "cr")
FX_SAMPLES = ("white", "pink", "brown")
WAVES = ("sawtooth", "square", "triangle")


def deep_copy(value: Any) -> Any:
    return json.loads(json.dumps(value))


def stable_split(pattern_id: str, val_percent: int = 5) -> str:
    digest = hashlib.sha256(pattern_id.encode("utf-8")).hexdigest()
    return "val" if int(digest[:8], 16) % 100 < val_percent else "train"


def read_jsonl(path: Path | str) -> Iterator[dict[str, Any]]:
    with Path(path).open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                yield json.loads(line)


def write_jsonl(path: Path | str, rows: Iterable[dict[str, Any]]) -> int:
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with out.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, separators=(",", ":"), sort_keys=True) + "\n")
            count += 1
    return count


def pitch_class(root: str) -> int:
    return PITCH_CLASS[root.strip().replace("m", "")]


def degree_to_midi(root: str, scale: str, octave: int, degree: int) -> int:
    intervals = SCALES.get(scale, SCALES["minor"])
    step = int(degree)
    octave_offset = step // len(intervals)
    index = step % len(intervals)
    root_midi = 12 * (octave + 1) + pitch_class(root)
    return root_midi + intervals[index] + 12 * octave_offset


def midi_to_note_name(midi: int) -> str:
    rounded = int(round(midi))
    return f"{SHARP_NAMES[rounded % 12].lower()}{rounded // 12 - 1}"


def note_name(pattern: dict[str, Any], degree: int, octave: int) -> str:
    return midi_to_note_name(degree_to_midi(pattern["root"], pattern["scale"], octave, degree))


def key_string(root: str) -> str:
    return f"{root}m"


def scale_string(root: str, octave: int, scale: str) -> str:
    name = "double:harmonic:major" if scale == "double harmonic" else scale.replace(" ", ":")
    return f"{root}{octave}:{name}"


def fmt(value: float, digits: int = 3) -> str:
    text = f"{float(value):.{digits}f}".rstrip("0").rstrip(".")
    return text or "0"


def spaced_hits(hits: list[int]) -> str:
    return " ".join("x" if hit else "~" for hit in hits)


def gain_pattern(hits: list[int]) -> str:
    return " ".join("1" if hit == 2 else "0.7" for hit in hits)


def sample_for(lane: str) -> tuple[str, ...]:
    return {"K": KICK_SAMPLES, "S": SNARE_SAMPLES, "H": HAT_SAMPLES, "P": PERC_SAMPLES}[lane]
