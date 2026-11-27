"""Filesystem safety, hashing and ffprobe helpers."""

from __future__ import annotations

import hashlib
import hmac
import json
import subprocess
from pathlib import Path

from .config import Config


class SecurityError(ValueError):
    pass


def bearer_ok(header: str | None, token: str) -> bool:
    if not token or not header or not header.startswith("Bearer "):
        return False
    return hmac.compare_digest(header[7:], token)


def resolve_inside(root: Path, requested: str) -> Path:
    """Resolve a user path and reject traversal, absolute paths and symlink escapes."""
    if not requested or "\x00" in requested:
        raise SecurityError("empty or invalid path")
    candidate = Path(requested)
    if candidate.is_absolute():
        raise SecurityError("absolute paths are not allowed")
    if ".." in candidate.parts:
        raise SecurityError("path traversal is not allowed")
    root_resolved = root.resolve()
    try:
        resolved = (root_resolved / candidate).resolve(strict=True)
    except FileNotFoundError as exc:
        raise SecurityError(f"file not found: {requested}") from exc
    if not resolved.is_relative_to(root_resolved):
        raise SecurityError("path escapes the data directory")
    return resolved


def inbox_file(config: Config, source: str) -> Path:
    if source.startswith(("http://", "https://")):
        raise SecurityError("URL downloads are disabled; put the file in inbox/")
    path = resolve_inside(config.inbox, source)
    if not path.is_file() or path.is_symlink():
        raise SecurityError("source must be a regular file in inbox/")
    return path


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def track_id_for(path: Path) -> str:
    return sha256_file(path)[:12]


def ffprobe_duration(path: Path) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(result.stdout or "{}")
    return float(payload.get("format", {}).get("duration", 0.0))


def validate_media_limits(config: Config, path: Path) -> float:
    size = path.stat().st_size
    if size > config.max_file_bytes:
        raise SecurityError(f"file too large ({size} bytes > {config.max_file_bytes})")
    duration = ffprobe_duration(path)
    if duration <= 0:
        raise SecurityError("could not read media duration")
    if duration > config.max_duration_s:
        raise SecurityError(f"audio too long ({duration:.0f}s > {config.max_duration_s}s)")
    return duration


def safe_slug(text: str) -> str:
    cleaned = "".join(char.lower() if char.isalnum() else "-" for char in text).strip("-")
    while "--" in cleaned:
        cleaned = cleaned.replace("--", "-")
    return cleaned or "track"
