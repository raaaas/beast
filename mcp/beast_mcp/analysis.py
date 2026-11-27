"""Tempo, beat, downbeat, key and energy analysis (CPU / librosa)."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Callable

import librosa
import numpy as np
from scipy.signal import butter, sosfiltfilt

Progress = Callable[[float, str], None]

HOP = 128
GENRE_RANGES = {"techno": (120.0, 155.0), "trance": (128.0, 145.0), "psytrance": (135.0, 150.0)}
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
PITCHES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def fold_bpm(bpm: float, genre_hint: str | None) -> float:
    if bpm <= 0 or not genre_hint or genre_hint not in GENRE_RANGES:
        return bpm
    low, high = GENRE_RANGES[genre_hint]
    for candidate in (bpm, bpm * 2.0, bpm / 2.0):
        if low <= candidate <= high:
            return candidate
    return bpm


def _lufs(path: Path) -> float | None:
    try:
        result = subprocess.run(
            ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
             "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
            capture_output=True, text=True, check=False,
        )
        match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", result.stderr, re.S)
        if not match:
            return None
        return float(json.loads(match.group(0))["input_i"])
    except (ValueError, KeyError, json.JSONDecodeError):
        return None


def _key_and_confidence(y: np.ndarray, sr: int) -> tuple[str, float, str]:
    sos = butter(4, 90, btype="high", fs=sr, output="sos")
    high = sosfiltfilt(sos, y)
    chroma = librosa.feature.chroma_cqt(y=high, sr=sr)
    profile = chroma.mean(axis=1)
    if float(profile.sum()) <= 0:
        return "unknown", 0.0, "unknown"
    profile = profile / profile.sum()
    scores: list[tuple[float, str, int]] = []
    for root in range(12):
        for mode, template in (("major", MAJOR), ("minor", MINOR)):
            scores.append((float(np.corrcoef(np.roll(template, root), profile)[0, 1]), mode, root))
    scores.sort(reverse=True)
    best, second = scores[0], scores[1]
    confidence = max(0.0, min(1.0, best[0]))
    return f"{PITCHES[best[2]]} {best[1]}", round(confidence, 3), f"{PITCHES[second[2]]} {second[1]}"


def analyze_file(
    path: Path,
    track_id: str,
    depth: str = "full",
    genre_hint: str | None = None,
    progress: Progress | None = None,
) -> dict[str, Any]:
    report = progress or (lambda _p, _m: None)
    report(0.05, "decoding audio")
    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = float(len(y) / sr)
    report(0.2, "tracking tempo and beats")
    onset = librosa.onset.onset_strength(y=y, sr=sr, hop_length=HOP)
    tempo, beat_times = librosa.beat.beat_track(
        onset_envelope=onset, sr=sr, hop_length=HOP, units="time", trim=False
    )
    raw_bpm = float(np.atleast_1d(tempo)[0])
    bpm = fold_bpm(raw_bpm, genre_hint)
    bpm_alt = raw_bpm if abs(raw_bpm - bpm) > 1e-6 else None
    beat_times = np.asarray(beat_times, dtype=float)
    beat_times = beat_times[beat_times < duration]
    report(0.45, "estimating downbeats and key")
    # Phase-align to the first tracked beat: four-on-floor techno has equal
    # kick energy on every beat, so the bar phase cannot be inferred from
    # low-band energy alone.
    downbeats = beat_times[::4].tolist()
    if len(downbeats) >= 2:
        bar_length = float(np.median(np.diff(downbeats)))
        refined_bpm = 240.0 / bar_length
        if abs(refined_bpm - bpm) < 3.0:
            bpm = refined_bpm
        bar_count = max(1, round((duration - downbeats[0]) / bar_length))
        downbeats = downbeats[:bar_count]
    key, key_confidence, key_alt = _key_and_confidence(y, sr)
    report(0.7, "measuring loudness and sections")
    lufs = _lufs(path)

    bars = max(1, len(downbeats))
    variation = float(np.std(np.diff(beat_times))) if len(beat_times) > 1 else 0.0
    result: dict[str, Any] = {
        "track_id": track_id,
        "bpm": round(bpm, 3),
        "bpm_alt": round(bpm_alt, 3) if bpm_alt is not None else None,
        "bpm_confidence": round(1.0 / (1.0 + variation), 3),
        "time_signature": "4/4",
        "beats": [round(float(value), 4) for value in beat_times],
        "downbeats": [round(float(value), 4) for value in downbeats],
        "key": key,
        "key_confidence": key_confidence,
        "key_alt": key_alt,
        "genre_hint": genre_hint,
        "lufs": lufs,
        "duration_s": round(duration, 3),
        "sections": [],
        "energy_curve": [],
    }
    if depth == "full":
        rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=512)[0]
        per_bar = max(1, int(len(rms) / bars))
        curve = []
        for index in range(bars):
            segment = rms[index * per_bar:(index + 1) * per_bar]
            curve.append(float(np.mean(segment)) if segment.size else 0.0)
        peak = max(curve) or 1.0
        curve = [round(value / peak, 3) for value in curve]
        result["energy_curve"] = curve
        block = 4
        for start in range(0, bars, block):
            end = min(bars, start + block)
            energy = float(np.mean(curve[start:end] or [0.0]))
            label = "drop" if energy > 0.65 else "build" if energy > 0.4 else "break" if start > 0 else "intro"
            result["sections"].append({"start_bar": start + 1, "end_bar": end, "label": label, "energy": round(energy, 3)})
    report(0.95, "analysis ready")
    return result


def write_analysis(work_dir: Path, analysis: dict[str, Any]) -> Path:
    work_dir.mkdir(parents=True, exist_ok=True)
    path = work_dir / "analysis.json"
    path.write_text(json.dumps(analysis, indent=2) + "\n")
    return path


def load_analysis(work_dir: Path) -> dict[str, Any] | None:
    path = work_dir / "analysis.json"
    return json.loads(path.read_text()) if path.exists() else None
