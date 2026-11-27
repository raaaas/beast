"""Environment configuration and data-directory layout."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

MAX_FILE_BYTES = 500 * 1024 * 1024
MAX_DURATION_S = 20 * 60


@dataclass(frozen=True)
class Config:
    data_dir: Path
    token: str
    port: int
    device: str
    max_file_bytes: int = MAX_FILE_BYTES
    max_duration_s: int = MAX_DURATION_S

    @classmethod
    def from_env(cls) -> "Config":
        data_dir = Path(os.environ.get("BEAST_DATA_DIR", ".data")).expanduser().resolve()
        return cls(
            data_dir=data_dir,
            token=os.environ.get("BEAST_TOKEN", ""),
            port=int(os.environ.get("BEAST_PORT", "8765")),
            device=os.environ.get("DEVICE", "cpu"),
        )

    @property
    def inbox(self) -> Path:
        return self.data_dir / "inbox"

    @property
    def work(self) -> Path:
        return self.data_dir / "work"

    @property
    def packs(self) -> Path:
        return self.data_dir / "packs"

    @property
    def jobs_db(self) -> Path:
        return self.data_dir / "jobs.sqlite"

    def ensure(self) -> None:
        for path in (self.data_dir, self.inbox, self.work, self.packs):
            path.mkdir(parents=True, exist_ok=True)
