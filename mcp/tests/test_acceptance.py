"""pytest acceptance tests for beast-mcp (MCP.md section 7)."""

from __future__ import annotations

import json
import shutil
import sqlite3
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import pytest
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
MCP = Path(__file__).resolve().parents[1]
VECTORS = ROOT / "testdata" / "grid-vectors.json"

from beast_mcp.analysis import analyze_file, write_analysis  # noqa: E402
from beast_mcp.config import Config  # noqa: E402
from beast_mcp.grid import parse_grid, print_grid  # noqa: E402
from beast_mcp.jobs import JobManager  # noqa: E402
from beast_mcp.pack import make_pack  # noqa: E402
from beast_mcp.security import SecurityError, inbox_file, resolve_inside  # noqa: E402
from beast_mcp.transcribe import run_transcribe_drums  # noqa: E402


@pytest.fixture(scope="session")
def synth(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    out = tmp_path_factory.mktemp("synth")
    subprocess.run(
        [sys.executable, str(MCP / "scripts" / "make_test_track.py"), "--out", str(out)],
        check=True,
    )
    truth = json.loads((out / "test_track.truth.json").read_text())
    return out / "test_track.wav", truth


@pytest.fixture()
def config(tmp_path: Path, synth: tuple[Path, dict]) -> Config:
    data = tmp_path / "data"
    cfg = Config(data_dir=data, token="test-token", port=8765, device="cpu")
    cfg.ensure()
    shutil.copyfile(synth[0], cfg.inbox / "test_track.wav")
    return cfg


def test_grid_roundtrip_shared_vectors() -> None:
    vectors = json.loads(VECTORS.read_text())
    for vector in vectors:
        doc = parse_grid(vector["grid_text"])
        assert doc == vector["expected_json"], vector["name"]
        assert parse_grid(print_grid(doc)) == doc


def test_path_traversal_rejected(config: Config, tmp_path: Path) -> None:
    with pytest.raises(SecurityError):
        resolve_inside(config.inbox, "../outside.wav")
    with pytest.raises(SecurityError):
        resolve_inside(config.inbox, "/etc/passwd")
    with pytest.raises(SecurityError):
        inbox_file(config, "https://example.com/a.wav")
    outside = tmp_path / "outside.wav"
    outside.write_bytes(b"nope")
    link = config.inbox / "escape.wav"
    link.symlink_to(outside)
    with pytest.raises(SecurityError):
        resolve_inside(config.inbox, "escape.wav")


def test_analysis_quality(config: Config, synth: tuple[Path, dict]) -> None:
    path, truth = synth
    result = analyze_file(path, "test", depth="quick")
    assert 127.5 <= result["bpm"] <= 128.5, result["bpm"]
    assert result["key"].lower() == truth["key"].lower()
    assert len(result["downbeats"]) >= 16
    errors = [abs(result["downbeats"][i] - truth["downbeats"][i]) for i in range(16)]
    assert max(errors) <= 0.030, f"max downbeat error {max(errors) * 1000:.1f} ms"


def test_drum_transcription_quality(config: Config, synth: tuple[Path, dict]) -> None:
    path, truth = synth
    work = config.work / "drums"
    work.mkdir()
    analysis = analyze_file(path, "test", depth="quick")
    write_analysis(work, analysis)
    run_transcribe_drums(path, "test", work)
    drums = json.loads((work / "drums.json").read_text())
    expected = truth["drums"]
    assert len(drums["bars"]) == expected["bars"]
    wrong = 0
    total = 0
    for index, bar in enumerate(drums["bars"]):
        for lane in ("K", "S", "H"):
            for step in range(16):
                want = truth["drums"][lane][index][step] == "x"
                got = bar[lane][step] == "x"
                wrong += int(want != got)
                total += 1
    assert wrong / total <= 0.01, f"{wrong}/{total} wrong drum cells"
    kicks = [bar["K"] for bar in drums["bars"]]
    assert all(cells[0] == "x" and cells[4] == "x" and cells[8] == "x" and cells[12] == "x" for cells in kicks)


def test_make_pack_validator(config: Config, synth: tuple[Path, dict]) -> None:
    path, _ = synth
    track_id = "testtrack001"
    work = config.work / track_id
    work.mkdir()
    analysis = analyze_file(path, track_id, depth="full")
    write_analysis(work, analysis)
    run_transcribe_drums(path, track_id, work)
    drums = json.loads((work / "drums.json").read_text())
    result = make_pack(
        track_id, path, "Synthetic Track", "BEAST", work, config.packs,
        analysis, drums, {}, [4, 8],
    )
    pack_path = Path(result["pack_path"])
    assert pack_path.exists()
    with zipfile.ZipFile(pack_path) as archive:
        names = set(archive.namelist())
        pack = json.loads(archive.read("pack.json"))
        assert "pack.json" in names and "pads.json" in names and "grid.txt" in names
        for loop in pack["loops"]:
            assert loop["file"] in names
            with archive.open(loop["file"]) as handle:
                info = sf.info(handle)
            duration = info.frames / info.samplerate
            expected = loop["bars"] * 4 * 60 / pack["bpm"]
            assert abs(duration - expected) <= 0.001, (loop["file"], duration, expected)
        pads = json.loads(archive.read("pads.json"))
        assert pads and all(".loopAt(" in pad["code"] for pad in pads)
        assert parse_grid(archive.read("grid.txt").decode())["bars"]


def test_restart_marks_running_job_error(config: Config) -> None:
    script = """
import time
from beast_mcp.config import Config
from beast_mcp.jobs import JobManager
manager = JobManager(Config.from_env())
job_id = manager.submit("slow", "track", lambda progress: (time.sleep(30), {})[1])
print(job_id, flush=True)
time.sleep(30)
"""
    child = subprocess.Popen(
        [sys.executable, "-c", script], cwd=str(MCP),
        env={**__import__("os").environ, "BEAST_DATA_DIR": str(config.data_dir)},
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
    )
    try:
        assert child.stdout is not None
        job_id = child.stdout.readline().strip()
        assert job_id
        deadline = time.time() + 5
        state = "queued"
        while time.time() < deadline:
            with sqlite3.connect(config.jobs_db) as db:
                row = db.execute("SELECT state FROM jobs WHERE id=?", (job_id,)).fetchone()
            state = row[0] if row else "missing"
            if state == "running":
                break
            time.sleep(0.05)
        assert state == "running"
        child.kill()
        child.wait(timeout=5)
        restarted = JobManager(config, start_worker=False)
        status = restarted.status(job_id)
        assert status["state"] == "error"
        assert "restarted" in status["message"]
    finally:
        if child.poll() is None:
            child.kill()


def test_genre_hint_octave_guard_and_token() -> None:
    from beast_mcp.analysis import fold_bpm
    from beast_mcp.security import bearer_ok

    assert fold_bpm(64.0, "techno") == 128.0
    assert fold_bpm(256.0, "techno") == 128.0
    assert fold_bpm(200.0, "techno") == 200.0
    assert bearer_ok("Bearer secret", "secret")
    assert not bearer_ok("Bearer wrong", "secret")
    assert not bearer_ok(None, "secret")
