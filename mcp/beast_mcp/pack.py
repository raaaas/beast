"""Loop cutting, loudness normalization, pad suggestions and pack zip."""

from __future__ import annotations

import json
import shutil
import zipfile
from pathlib import Path
from typing import Any, Callable

import librosa
import numpy as np
import soundfile as sf

from .grid import print_grid
from .security import safe_slug

Progress = Callable[[float, str], None]
GROUP = {"drums": "drums", "bass": "bass", "other": "synth", "vocals": "sample", "mix": "sample"}
COLOR_GROUP = {"drums": "drums", "bass": "bass", "other": "synth", "vocals": "sample", "mix": "sample"}


def build_grid_text(
    analysis: dict[str, Any],
    drums: dict[str, Any] | None,
    notes: dict[str, dict[str, Any]],
    from_bar: int,
    to_bar: int,
) -> str:
    downbeats = analysis.get("downbeats") or []
    total = len(downbeats)
    start = max(1, min(from_bar, total))
    end = max(start, min(to_bar, total))
    drum_bars = {int(bar["bar"]): bar for bar in (drums or {}).get("bars", [])}
    note_lanes: dict[str, dict[int, list[str]]] = {"B": {}, "M": {}}
    for lane, stem in (("B", "bass"), ("M", "other")):
        grid_notes: dict[int, list[str]] = {}
        for note in (notes.get(stem) or {}).get("notes", []):
            bar = int(note["bar"])
            step = int(note["step"])
            if bar < start or bar > end:
                continue
            cells = grid_notes.setdefault(bar, ["."] * 16)
            name = librosa.midi_to_note(int(note["midi"]), unicode=False).lower()
            cells[step] = name
            for offset in range(1, max(1, int(note.get("length_steps", 1)))):
                if step + offset < 16:
                    cells[step + offset] = "-"
        note_lanes[lane] = grid_notes

    bars: list[dict[str, Any]] = []
    for bar in range(start, end + 1):
        lanes: dict[str, str] = {}
        drum_bar = drum_bars.get(bar)
        if drum_bar:
            for lane in ("K", "S", "H", "P"):
                if drum_bar.get(lane):
                    lanes[lane] = drum_bar[lane]
        for lane in ("B", "M"):
            cells = note_lanes[lane].get(bar)
            if cells:
                lanes[lane] = "".join(cells)
        if lanes:
            bars.append({"bar": bar, "lanes": lanes})
    if not bars:
        raise ValueError("no data for requested bars")
    key = analysis["key"]
    if key.endswith(" minor"):
        key = key[: -len(" minor")] + "m"
    elif key.endswith(" major"):
        key = key[: -len(" major")]
    return print_grid({"version": 1, "bpm": analysis["bpm"], "key": key, "steps": 16, "bars": bars})


def _load_audio(path: Path) -> tuple[np.ndarray, int]:
    data, sr = sf.read(path, always_2d=True)
    if sr != 44100:
        data = librosa.resample(data.T, orig_sr=sr, target_sr=44100).T
        sr = 44100
    return data.astype(np.float64), sr


def _cut(data: np.ndarray, sr: int, start_s: float, duration_s: float) -> np.ndarray | None:
    start = int(round(start_s * sr))
    length = int(round(duration_s * sr))
    if start < 0 or start + length > len(data):
        return None
    segment = data[start:start + length].copy()
    fade = max(1, int(0.005 * sr))
    segment[:fade] *= np.linspace(0.0, 1.0, fade)[:, None]
    segment[-fade:] *= np.linspace(1.0, 0.0, fade)[:, None]
    rms = float(np.sqrt(np.mean(segment**2))) or 1e-9
    segment *= min(4.0, 0.16 / rms)
    peak = float(np.max(np.abs(segment))) or 1.0
    if peak > 0.97:
        segment *= 0.97 / peak
    return segment


def make_pack(
    track_id: str,
    track_path: Path,
    title: str,
    artist: str,
    work_dir: Path,
    config_packs: Path,
    analysis: dict[str, Any],
    drums: dict[str, Any] | None,
    notes: dict[str, dict[str, Any]],
    loop_bars: list[int],
    progress: Progress | None = None,
) -> dict[str, Any]:
    report = progress or (lambda _p, _m: None)
    slug = safe_slug(title or track_id)
    downbeats = analysis.get("downbeats") or []
    if len(downbeats) < 2:
        raise ValueError("analysis has no usable downbeats")
    bpm = float(analysis["bpm"])
    bar_length = 4.0 * 60.0 / bpm
    bars_total = len(downbeats)
    sections = analysis.get("sections") or [{"label": "full", "start_bar": 1, "end_bar": bars_total}]
    stems_dir = work_dir / "stems"
    sources: list[tuple[str, Path]] = []
    for stem in ("drums", "bass", "other", "vocals"):
        if (stems_dir / f"{stem}.wav").exists():
            sources.append((stem, stems_dir / f"{stem}.wav"))
    warnings: list[str] = []
    if not sources:
        sources = [("mix", track_path)]
        warnings.append("stems unavailable; loops use the original mix")

    pack_dir = config_packs / track_id
    if pack_dir.exists():
        shutil.rmtree(pack_dir)
    (pack_dir / "loops").mkdir(parents=True)
    (pack_dir / "stems").mkdir(parents=True)
    loops: list[dict[str, Any]] = []
    pads: list[dict[str, Any]] = []
    used_names: set[str] = set()
    pad_index = 0

    for stem, source in sources:
        data, sr = _load_audio(source)
        if stem != "mix":
            shutil.copyfile(source, pack_dir / "stems" / f"{stem}.wav")
        for section in sections:
            section_name = safe_slug(str(section.get("label", "full")))
            section_start = max(1, int(section.get("start_bar", 1)))
            for bars in loop_bars:
                bars = int(bars)
                if bars <= 0 or section_start - 1 + bars > bars_total:
                    continue
                start_s = downbeats[section_start - 1]
                segment = _cut(data, sr, start_s, bars * bar_length)
                if segment is None:
                    continue
                name = f"{slug}_{stem}_{section_name}_{bars}bars"
                base = name
                suffix = 2
                while name in used_names:
                    name = f"{base}_{suffix}"
                    suffix += 1
                used_names.add(name)
                rel = f"loops/{name}.wav"
                sf.write(pack_dir / rel, segment, sr, subtype="PCM_16")
                loops.append({"file": rel, "stem": stem, "section": section_name, "bars": bars})
                group = GROUP.get(stem, "sample")
                col = [0, 2, 3, 5][pad_index % 4]
                row = pad_index // 4
                pads.append({
                    "id": name,
                    "col": col,
                    "row": row,
                    "label": f"{stem.upper()[:5]} {bars}B"[:10],
                    "group": COLOR_GROUP.get(stem, "sample"),
                    "kind": "sample",
                    "code": f's("{name}").loopAt({bars})',
                    "mode": "loop",
                    "quantize": "cycle",
                    "locked": False,
                    "aiTouched": False,
                    "sampleRef": name,
                    "source": "code",
                })
                pad_index += 1
    if not loops:
        raise ValueError("no loops could be cut; track is shorter than the requested sections")
    report(0.8, "writing pack metadata")
    (pack_dir / "pads.json").write_text(json.dumps(pads, indent=2) + "\n")
    (pack_dir / "grid.txt").write_text(
        build_grid_text(analysis, drums, notes, 1, bars_total)
    )
    pack_json = {
        "format": 1,
        "id": track_id,
        "slug": slug,
        "title": title,
        "artist": artist,
        "bpm": bpm,
        "key": analysis["key"],
        "bars": bars_total,
        "duration_s": analysis["duration_s"],
        "sections": sections,
        "stems": [stem for stem, _ in sources],
        "loops": loops,
        "warnings": warnings,
    }
    (pack_dir / "pack.json").write_text(json.dumps(pack_json, indent=2) + "\n")
    zip_path = config_packs / track_id / f"{slug}.beastpack.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(pack_dir.rglob("*")):
            if file.is_file() and file != zip_path:
                archive.write(file, file.relative_to(pack_dir))
    report(0.98, "pack zipped")
    return {
        "pack_path": str(zip_path),
        "size_mb": round(zip_path.stat().st_size / (1024 * 1024), 3),
        "pads": len(pads),
        "loops": len(loops),
        "warnings": warnings,
    }
