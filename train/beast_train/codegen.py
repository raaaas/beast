"""Canonical Strudel code generation from structured BEAST patterns.

Mirrors the style of web/src/engine/visual/{drums,mono}.ts but is standalone so
the Kaggle pipeline does not need the web toolchain.
"""

from __future__ import annotations

from typing import Any

from .common import fmt, gain_pattern, scale_string, spaced_hits


def _tail(params: dict[str, Any], code: str) -> str:
    lpf = params.get("lpf")
    if lpf:
        code += f".lpf({int(lpf)})"
    mult = int(params.get("time_mult", 1) or 1)
    if mult > 1:
        code += f".fast({mult})"
    return code


def drums_code(pattern: dict[str, Any]) -> str:
    params = pattern["params"]
    lanes: list[str] = []
    for lane in params.get("lanes", []):
        hits = lane["hits"]
        if not any(hits):
            continue
        code = f's("{lane["sample"]}").struct("{spaced_hits(hits)}")'
        if any(hit == 2 for hit in hits):
            code += f'.gain("{gain_pattern(hits)}")'
        else:
            code += ".gain(0.8)"
        lanes.append(code)
    if not lanes:
        return "silence"
    code = f"stack({', '.join(lanes)})"
    swing = float(params.get("swing", 0))
    if swing > 0.001:
        code += f".swingBy({fmt(swing)}, 4)"
    return _tail(params, code)


def mono_code(pattern: dict[str, Any]) -> str:
    params = pattern["params"]
    notes = sorted(params.get("notes", []), key=lambda note: note["step"])
    tokens: list[str] = []
    cursor = 0
    for note in notes:
        step = int(note["step"])
        if step < cursor or step >= 16:
            continue
        length = max(1, min(int(note.get("len", 1)), 16 - step))
        if step > cursor:
            tokens.append(f"~@{step - cursor}")
        degree = int(note["degree"])
        tokens.append(f"{degree}@{length}" if length > 1 else str(degree))
        cursor = step + length
    if cursor < 16:
        tokens.append(f"~@{16 - cursor}")
    if not any(not token.startswith("~") for token in tokens):
        return "silence"
    synth = params["synth"]
    token_text = " ".join(tokens)
    scale = scale_string(pattern["root"], params["octave"], pattern["scale"])
    code = f'n("{token_text}").scale("{scale}")'
    code += f'.s("{synth["wave"]}")'
    code += f'.lpf({int(synth["cutoff"])}).lpq({fmt(synth["resonance"])})'
    code += f'.lpenv({fmt(synth["envMod"])})'
    code += f'.decay({fmt(synth["decay"])})'
    code += f'.distort({fmt(synth["distort"])})'
    code += f'.gain({fmt(synth["gain"])})'
    return _tail(params, code)


def sample_code(pattern: dict[str, Any]) -> str:
    params = pattern["params"]
    hits = params["hits"]
    if not any(hits):
        return "silence"
    code = f's("{params["sample"]}").struct("{spaced_hits(hits)}")'
    if any(hit == 2 for hit in hits):
        code += f'.gain("{gain_pattern(hits)}")'
    else:
        code += ".gain(0.75)"
    swing = float(params.get("swing", 0))
    if swing > 0.001:
        code += f".swingBy({fmt(swing)}, 4)"
    return _tail(params, code)


def fx_code(pattern: dict[str, Any]) -> str:
    params = pattern["params"]
    hits = params["hits"]
    if not any(hits):
        return "silence"
    code = f's("{params["sample"]}").struct("{spaced_hits(hits)}")'
    if any(hit == 2 for hit in hits):
        code += f'.gain("{gain_pattern(hits)}")'
    else:
        code += ".gain(0.5)"
    kind = params.get("kind")
    if kind == "sweep":
        code += f'.lpf(sine.range({int(params["lpf_low"])}, {int(params["lpf_high"])}).slow(4))'
    elif kind == "riser":
        code += f'.lpf(sine.range({int(params["lpf_low"])}, {int(params["lpf_high"])}).slow(8))'
    swing = float(params.get("swing", 0))
    if swing > 0.001:
        code += f".swingBy({fmt(swing)}, 4)"
    return _tail(params, code)


def to_code(pattern: dict[str, Any]) -> str:
    group = pattern["group"]
    if group == "drums":
        return drums_code(pattern)
    if group in ("bass", "synth"):
        return mono_code(pattern)
    if group == "sample":
        return sample_code(pattern)
    if group == "fx":
        return fx_code(pattern)
    raise ValueError(f"unknown group {group}")
