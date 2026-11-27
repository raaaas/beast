"""BEAST-GRID v1 parser/printer plus a renderer for structured patterns.

The parser/printer is a port of mcp/beast_mcp/grid.py and must stay byte-for-byte
compatible with the shared vectors in testdata/grid-vectors.json.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

LANE_ORDER = ("K", "S", "H", "P", "B", "M")
NOTE_LANES = ("B", "M")
HEADER_RE = re.compile(r"^#BEAST-GRID v1 bpm=(\d+(?:\.\d+)?) key=(\S+) steps=(\d+)$")
NOTE_RE = re.compile(r"^[a-g](?:#|b)?[0-9]")


class GridError(ValueError):
    pass


def _parse_drums(value: str, steps: int) -> str:
    if any(char not in "x." for char in value):
        raise GridError("drum lane may only contain x and .")
    if len(value) > steps:
        raise GridError(f"too many steps ({len(value)} > {steps})")
    return value + "." * (steps - len(value))


def _parse_notes(value: str, steps: int) -> str:
    cells: list[str] = []
    index = 0
    holding = False
    while index < len(value):
        char = value[index]
        if char == " ":
            index += 1
            continue
        if char == ".":
            cells.append(".")
            holding = False
            index += 1
        elif char == "-":
            if not holding:
                raise GridError("hold '-' without a preceding note")
            cells.append("-")
            index += 1
        else:
            match = NOTE_RE.match(value[index:])
            if not match:
                raise GridError(f"bad note token at {value[index:]!r}")
            cells.append(match.group(0))
            holding = True
            index += len(match.group(0))
        if len(cells) > steps:
            raise GridError(f"too many steps (> {steps})")
    return "".join(cells) + "." * (steps - len(cells))


def parse_grid(text: str) -> dict[str, Any]:
    lines = [line.strip() for line in text.replace("\r\n", "\n").split("\n")]
    cursor = 0
    while cursor < len(lines) and not lines[cursor]:
        cursor += 1
    if cursor >= len(lines):
        raise GridError("missing header")
    header = HEADER_RE.match(lines[cursor])
    if not header:
        raise GridError("expected '#BEAST-GRID v1 bpm=... key=... steps=...'")
    bpm = float(header.group(1))
    key = header.group(2)
    steps = int(header.group(3))
    if bpm <= 0 or steps <= 0:
        raise GridError("invalid bpm or steps")

    bars: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    seen: set[int] = set()
    for cursor in range(cursor + 1, len(lines)):
        line = lines[cursor]
        if not line:
            continue
        bar_match = re.match(r"^bar (\d+)(?: = bar (\d+))?$", line)
        if bar_match:
            bar = int(bar_match.group(1))
            if bar in seen:
                raise GridError(f"duplicate bar {bar}")
            repeat = int(bar_match.group(2)) if bar_match.group(2) else None
            if repeat is not None:
                if repeat == bar or repeat not in seen:
                    raise GridError(f"repeat references unknown bar {repeat}")
                current = {"bar": bar, "repeatOf": repeat}
            else:
                current = {"bar": bar, "lanes": {}}
            seen.add(bar)
            bars.append(current)
            continue
        lane_match = re.match(r"^([KSHPMB]):\s*(.*)$", line)
        if not lane_match:
            raise GridError(f"unexpected line {line!r}")
        if current is None:
            raise GridError("lane before first bar")
        if "repeatOf" in current:
            raise GridError("repeated bar cannot have lanes")
        lane, value = lane_match.group(1), lane_match.group(2)
        lanes = current["lanes"]
        if lane in lanes:
            raise GridError(f"duplicate lane {lane}")
        lanes[lane] = _parse_notes(value, steps) if lane in NOTE_LANES else _parse_drums(value, steps)
    if not bars:
        raise GridError("no bars")
    return {"version": 1, "bpm": bpm, "key": key, "steps": steps, "bars": bars}


def print_grid(doc: dict[str, Any]) -> str:
    bpm = doc["bpm"]
    bpm_text = str(int(bpm)) if float(bpm).is_integer() else str(bpm)
    lines = [f"#BEAST-GRID v1 bpm={bpm_text} key={doc['key']} steps={doc['steps']}"]
    for bar in doc["bars"]:
        repeat = f" = bar {bar['repeatOf']}" if "repeatOf" in bar else ""
        lines.append(f"bar {bar['bar']}{repeat}")
        for lane in LANE_ORDER:
            value = bar.get("lanes", {}).get(lane)
            if value is not None:
                lines.append(f"{lane}: {value}")
    return "\n".join(lines) + "\n"


def render_notes(notes: list[dict[str, Any]], pattern: dict[str, Any], octave: int) -> str:
    from .common import note_name

    cells = ["."] * 16
    starts = {int(note["step"]) for note in notes if 0 <= int(note["step"]) < 16}
    for note in sorted(notes, key=lambda item: item["step"]):
        step = int(note["step"])
        if step < 0 or step >= 16 or cells[step] != ".":
            continue
        length = max(1, min(int(note.get("len", 1)), 16 - step))
        cells[step] = note_name(pattern, int(note["degree"]), octave)
        for index in range(step + 1, step + length):
            if index in starts or cells[index] != ".":
                break
            cells[index] = "-"
    return "".join(cells)


def render_pattern(pattern: dict[str, Any]) -> dict[str, Any]:
    params = pattern["params"]
    lanes: dict[str, str] = {}
    group = pattern["group"]
    if group == "drums":
        for lane in params.get("lanes", []):
            lanes[lane["lane"]] = "".join("x" if hit else "." for hit in lane["hits"])
    elif group in ("bass", "synth"):
        lane = "B" if group == "bass" else "M"
        lanes[lane] = render_notes(params.get("notes", []), pattern, params["octave"])
    elif group in ("sample", "fx"):
        lanes["P"] = "".join("x" if hit else "." for hit in params["hits"])
    return {
        "version": 1,
        "bpm": pattern["bpm"],
        "key": pattern["key"],
        "steps": pattern["steps"],
        "bars": [{"bar": 1, "lanes": lanes}],
    }


def render_text(pattern: dict[str, Any]) -> str:
    return print_grid(render_pattern(pattern))


def load_vectors(path: Path | None = None) -> list[dict[str, Any]]:
    vector_path = path or Path(__file__).resolve().parents[2] / "testdata" / "grid-vectors.json"
    return json.loads(Path(vector_path).read_text())
