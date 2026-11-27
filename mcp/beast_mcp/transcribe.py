"""Band-split drum transcription and pyin monophonic notes (CPU)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Callable

import librosa
import numpy as np
from scipy.signal import butter, sosfiltfilt

from .analysis import analyze_file

Progress = Callable[[float, str], None]


def _band(mono: np.ndarray, sr: int, low: float, high: float) -> np.ndarray:
    sos = butter(4, [low, high], btype="band", fs=sr, output="sos")
    return sosfiltfilt(sos, mono)


def _step_rms(signal: np.ndarray, sr: int, start: float, step: float) -> float:
    segment = signal[int(start * sr):int((start + step * 0.8) * sr)]
    return float(np.sqrt(np.mean(segment**2))) if segment.size else 0.0


def band_split_drums(
    path: Path,
    track_id: str,
    analysis: dict[str, Any],
    source: str,
    warning: str | None = None,
    progress: Progress | None = None,
) -> dict[str, Any]:
    report = progress or (lambda _p, _m: None)
    report(0.1, "loading drum signal")
    y, sr = librosa.load(path, sr=22050, mono=True)
    downbeats = analysis.get("downbeats") or []
    beats = analysis.get("beats") or []
    if len(downbeats) < 2 or len(beats) < 2:
        raise ValueError("analysis needs at least two downbeats")
    bar_length = downbeats[1] - downbeats[0]
    step = bar_length / 16.0
    bars = min(len(downbeats), max(1, round((len(y) / sr - downbeats[0]) / bar_length)))
    report(0.3, "splitting bands")
    low = _band(y, sr, 20, 90)
    mid = _band(y, sr, 600, 4000)
    high = _band(y, sr, 6000, 11000)

    energies: dict[str, np.ndarray] = {"K": np.zeros(bars * 16), "S": np.zeros(bars * 16), "H": np.zeros(bars * 16)}
    samples: dict[str, list[float]] = {"K": [], "S": [], "H": []}
    for bar in range(bars):
        for step_index in range(16):
            time = downbeats[bar] + step_index * step
            for lane, signal in (("K", low), ("S", mid), ("H", high)):
                value = _step_rms(signal, sr, time, step)
                energies[lane][step_index + bar * 16] = value
                samples[lane].append(value)
    thresholds = {
        "K": max(0.02, float(np.mean(samples["K"]) + 0.8 * np.std(samples["K"]))),
        "S": max(0.002, float(np.mean(samples["S"]) + 0.5 * np.std(samples["S"]))),
        "H": max(0.0015, 0.25 * float(np.mean(samples["H"]))),
    }
    report(0.6, "quantizing hits to the 16th grid")
    result: list[dict[str, Any]] = []
    for bar in range(bars):
        masks = {lane: ["."] * 16 for lane in ("K", "S", "H")}
        for step_index in range(16):
            index = step_index + bar * 16
            if energies["K"][index] >= thresholds["K"]:
                masks["K"][step_index] = "x"
            snare = energies["S"][index] >= thresholds["S"]
            if snare:
                masks["S"][step_index] = "x"
            if not snare and energies["H"][index] >= thresholds["H"]:
                masks["H"][step_index] = "x"
        result.append({"bar": bar + 1, "K": "".join(masks["K"]), "S": "".join(masks["S"]), "H": "".join(masks["H"])})
    report(0.95, "drums ready")
    return {
        "track_id": track_id,
        "source": source,
        "warning": warning,
        "bpm": analysis.get("bpm"),
        "thresholds": thresholds,
        "bars": result,
    }


def run_transcribe_drums(
    track_path: Path,
    track_id: str,
    work_dir: Path,
    progress: Progress | None = None,
) -> dict[str, Any]:
    analysis_path = work_dir / "analysis.json"
    analysis = json.loads(analysis_path.read_text()) if analysis_path.exists() else None
    if analysis is None:
        analysis = analyze_file(track_path, track_id, depth="quick", progress=progress)
        analysis_path.write_text(json.dumps(analysis, indent=2) + "\n")
    drum_path = work_dir / "stems" / "drums.wav"
    source = "stems/drums.wav"
    warning = None
    if not drum_path.exists():
        drum_path = track_path
        source = "mix"
        warning = "stems unavailable; used the mix with band-split drums"
    result = band_split_drums(drum_path, track_id, analysis, source, warning, progress)
    (work_dir / "drums.json").write_text(json.dumps(result, indent=2) + "\n")
    return {"path": str(work_dir / "drums.json"), "source": source, "warning": warning, "bars": len(result["bars"])}


def _snap(time: float, downbeats: list[float], step: float) -> tuple[int, int, float]:
    bar = 0
    for index, start in enumerate(downbeats):
        if start <= time + 1e-6:
            bar = index
        else:
            break
    step_index = int(round((time - downbeats[bar]) / step)) % 16
    grid_time = downbeats[bar] + step_index * step
    return bar, step_index, abs(time - grid_time)


def run_transcribe_notes(
    track_path: Path,
    track_id: str,
    work_dir: Path,
    stem: str = "bass",
    engine: str = "mono-pitch",
    progress: Progress | None = None,
) -> dict[str, Any]:
    if engine != "mono-pitch":
        raise ValueError(f"engine '{engine}' is unavailable; install it explicitly or use mono-pitch")
    report = progress or (lambda _p, _m: None)
    analysis_path = work_dir / "analysis.json"
    analysis = json.loads(analysis_path.read_text()) if analysis_path.exists() else None
    if analysis is None:
        analysis = analyze_file(track_path, track_id, depth="quick", progress=progress)
        analysis_path.write_text(json.dumps(analysis, indent=2) + "\n")
    source = work_dir / "stems" / f"{stem}.wav"
    warning = None
    if not source.exists():
        source = track_path
        warning = f"{stem} stem unavailable; used the mix"
    report(0.1, "loading note source")
    y, sr = librosa.load(source, sr=22050, mono=True)
    f0, voiced, _ = librosa.pyin(y, fmin=librosa.note_to_hz("C1"), fmax=librosa.note_to_hz("C6"), sr=sr)
    times = librosa.times_like(f0, sr=sr)
    downbeats = analysis.get("downbeats") or []
    beats = analysis.get("beats") or []
    if len(downbeats) < 2 or len(beats) < 2:
        raise ValueError("analysis needs downbeats")
    step = (downbeats[1] - downbeats[0]) / 16.0
    notes: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for time, freq, is_voiced in zip(times, f0, voiced):
        if not is_voiced or not np.isfinite(freq):
            if current:
                notes.append(current)
                current = None
            continue
        midi = int(round(librosa.hz_to_midi(freq)))
        bar, step_index, distance = _snap(float(time), downbeats, step)
        if distance > step / 2:
            continue
        if current and current["midi"] == midi and current["bar"] == bar + 1 and step_index - current["step"] <= 2:
            continue
        if current:
            notes.append(current)
        current = {"bar": bar + 1, "step": step_index, "midi": midi, "length_steps": 1}
    if current:
        notes.append(current)
    for note in notes:
        note["length_steps"] = max(1, note["length_steps"])
    result = {"track_id": track_id, "stem": stem, "warning": warning, "notes": notes}
    (work_dir / f"notes_{stem}.json").write_text(json.dumps(result, indent=2) + "\n")
    return {"path": str(work_dir / f"notes_{stem}.json"), "notes": len(notes), "warning": warning}
