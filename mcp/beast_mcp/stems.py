"""Stem separation plug-in. CPU Demucs is optional and clearly reported."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

Progress = Callable[[float, str], None]
STEMS = ("drums", "bass", "other", "vocals")


class EngineUnavailable(RuntimeError):
    pass


def demucs_available() -> bool:
    try:
        import demucs  # noqa: F401
        return True
    except ImportError:
        return False


def run_separate_stems(
    track_path: Path,
    track_id: str,
    work_dir: Path,
    progress: Progress | None = None,
) -> dict[str, Any]:
    report = progress or (lambda _p, _m: None)
    if not demucs_available():
        raise EngineUnavailable(
            "demucs is not installed (CPU torch install was not attempted in this environment); "
            "install the optional stems engine or use the mix/drums fallback"
        )
    report(0.1, "running demucs")
    out = work_dir / "stems"
    out.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [sys.executable, "-m", "demucs", "-n", "htdemucs", "-o", str(out), str(track_path)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"demucs failed: {result.stderr[-1000:]}")
    produced = next(out.glob("htdemucs/*"), None)
    if produced is None:
        raise RuntimeError("demucs produced no output directory")
    for stem in STEMS:
        source = produced / f"{stem}.wav"
        if source.exists():
            shutil.copyfile(source, out / f"{stem}.wav")
    report(0.95, "stems ready")
    return {"stems": list(STEMS), "path": str(out)}
