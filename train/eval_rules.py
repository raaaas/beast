"""Deterministic rules baseline used by eval_model.py (no trained model)."""

from __future__ import annotations

import re
from typing import Any

from beast_train.grid import NOTE_LANES, parse_grid

DRUM_SAMPLE = {"K": "sbd", "S": "cp", "H": "hh", "P": "rim"}


def _spaced(lane: str) -> str:
    return " ".join("x" if char == "x" else "~" for char in lane)


def _note_tokens(lane: str) -> str:
    tokens: list[str] = []
    index = 0
    while index < len(lane):
        if lane[index] in ".-":
            run = 1
            while index + run < len(lane) and lane[index + run] in ".-":
                run += 1
            tokens.append(f"~@{run}" if run > 1 else "~")
            index += run
            continue
        width = 3 if index + 1 < len(lane) and lane[index + 1] in "#b" else 2
        token = lane[index:index + width]
        index += width
        length = 1
        while index < len(lane) and lane[index] == "-":
            length += 1
            index += 1
        tokens.append(f"{token}@{length}" if length > 1 else token)
    return " ".join(tokens)


def rules_from_grid(text: str) -> str:
    doc = parse_grid(text)
    lanes: list[str] = []
    for bar in doc["bars"]:
        if "repeatOf" in bar:
            continue
        for lane, value in bar.get("lanes", {}).items():
            has_event = "x" in value if lane not in NOTE_LANES else any(char not in ".-" for char in value)
            if not has_event:
                continue
            if lane in NOTE_LANES:
                lanes.append(f'note("{_note_tokens(value)}").s("sawtooth").gain(0.7)')
            else:
                lanes.append(f's("{DRUM_SAMPLE[lane]}").struct("{_spaced(value)}").gain(0.8)')
    if not lanes:
        return "silence"
    return lanes[0] if len(lanes) == 1 else f"stack({', '.join(lanes)})"


def _replace_first_sample(code: str, sample: str) -> str:
    current = re.search(r's\("([^"]+)"\)', code)
    if current and current.group(1) == sample:
        sample = "rim" if sample != "rim" else "cb"
    return re.sub(r's\("[^"]+"\)', f's("{sample}")', code, count=1)


def rules_edit(code_before: str, instruction: str) -> str:
    text = instruction.lower()
    code = code_before
    if "hat" in text:
        hat = 's("hh").struct("~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~").gain(0.7)'
        return f"stack({code}, {hat})"
    if "double" in text or "twice as fast" in text:
        return f"({code}).fast(2)"
    if "scale" in text:
        current = re.search(r'\.scale\("([^"]+)"\)', code)
        target = "D1:phrygian" if current and "harmonic:minor" in current.group(1) else "A1:harmonic:minor"
        return re.sub(r'\.scale\("[^"]+"\)', f'.scale("{target}")', code, count=1)
    if "darker" in text or "filter" in text or "muffled" in text or "brightness" in text:
        values = [int(value) for value in re.findall(r"\.lpf\((\d+)\)", code)]
        target = max(150, min(values) - 150) if values else 700
        return f"({code}).lpf({target})"
    if "sparse" in text or "space" in text or "thin" in text or "strip" in text:
        return f"({code}).degradeBy(0.25)"
    if "sample" in text or "percussion" in text or "one-shot" in text:
        return _replace_first_sample(code, "rim")
    if "accent" in text or "stronger" in text:
        return f'({code}).gain("1 0.7")'
    if "remove" in text or "straight" in text or ("take" in text and "swing" in text):
        return re.sub(r"\.swingBy\([^)]*\)", "", code)
    if "swing" in text or "shuffle" in text:
        return f"({code}).swingBy(0.15, 4)"
    if "square" in text or "oscillator" in text or "waveform" in text or "wave" in text:
        current = re.search(r'\.s\("(sawtooth|square|triangle)"\)', code)
        target = "square" if not current or current.group(1) != "square" else "sawtooth"
        return re.sub(r'\.s\("(sawtooth|square|triangle)"\)', f'.s("{target}")', code, count=1)
    if "octave" in text:
        return re.sub(r'"([A-G][#b]?)(\d):', lambda m: f'"{m.group(1)}{int(m.group(2)) + 1}:', code, count=1)
    return code


def baseline(row: dict[str, Any]) -> str:
    if row.get("kind") == "grid":
        return rules_from_grid(row["grid"])
    return rules_edit(row["code_before"], row["instruction"])
