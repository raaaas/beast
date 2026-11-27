#!/usr/bin/env python3
"""Generate a deterministic 30 s / 128 BPM synthetic techno test track + truth."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
BPM = 128.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
BARS = 16
DURATION = BARS * BAR
K_STEPS = [0, 4, 8, 12]  # 1-indexed: 1,5,9,13
S_STEPS = [4, 12]
H_STEPS = [2, 6, 10, 14]
BASS_NOTES = [110.0, 130.8128, 164.8138, 110.0]  # A2, C3, E3, A2 => A minor


def kick(seconds: float) -> np.ndarray:
    length = int(0.32 * SR)
    t = np.arange(length) / SR
    env = np.exp(-t * 18.0)
    body = 0.9 * np.sin(2 * np.pi * 50.0 * t) * env
    click = 0.35 * np.sin(2 * np.pi * 180.0 * t) * np.exp(-t * 80.0)
    return body + click


def clap() -> np.ndarray:
    rng = np.random.default_rng(2)
    length = int(0.16 * SR)
    noise = rng.normal(0, 1, length)
    # cheap band emphasis around 1.5-2.5 kHz
    noise = np.diff(noise, prepend=0.0)
    env = np.exp(-np.arange(length) / SR * 28.0)
    return 0.38 * noise * env


def hat() -> np.ndarray:
    rng = np.random.default_rng(3)
    length = int(0.06 * SR)
    noise = rng.normal(0, 1, length)
    noise = np.diff(noise, n=2, prepend=[0.0, 0.0])
    env = np.exp(-np.arange(length) / SR * 90.0)
    return 0.20 * noise * env


def bass(freq: float, seconds: float = 0.22) -> np.ndarray:
    length = int(seconds * SR)
    t = np.arange(length) / SR
    env = np.exp(-t * 9.0)
    return 0.28 * (np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(4 * np.pi * freq * t)) * env


def add(buffer: np.ndarray, sound: np.ndarray, at: float, gain: float = 1.0) -> None:
    start = int(round(at * SR))
    end = min(len(buffer), start + len(sound))
    if start < len(buffer):
        buffer[start:end] += gain * sound[: end - start]


def render() -> np.ndarray:
    audio = np.zeros(int(DURATION * SR), dtype=np.float64)
    clicks = [kick(0.0), clap(), hat()]
    for bar in range(BARS):
        bar_start = bar * BAR
        for step in K_STEPS:
            add(audio, clicks[0], bar_start + step * BEAT / 4.0, 0.85)
        for step in S_STEPS:
            add(audio, clicks[1], bar_start + step * BEAT / 4.0, 0.8)
        for step in H_STEPS:
            add(audio, clicks[2], bar_start + step * BEAT / 4.0, 0.75)
        for index, freq in enumerate(BASS_NOTES):
            at = bar_start + (index * 2 + 1) * BEAT / 2.0
            add(audio, bass(freq), at, 0.9)
    peak = float(np.max(np.abs(audio))) or 1.0
    audio = audio / peak * 0.89
    stereo = np.stack([audio, audio], axis=1)
    return stereo


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=".", help="output directory")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    audio_path = out / "test_track.wav"
    truth_path = out / "test_track.truth.json"
    sf.write(audio_path, render(), SR, subtype="PCM_16")
    truth = {
        "bpm": BPM,
        "duration_s": DURATION,
        "key": "A minor",
        "downbeats": [round(bar * BAR, 6) for bar in range(BARS)],
        "drums": {
            "bars": BARS,
            "K": ["x...x...x...x..." for _ in range(BARS)],
            "S": ["....x.......x..." for _ in range(BARS)],
            "H": ["..x...x...x...x." for _ in range(BARS)],
        },
    }
    truth_path.write_text(json.dumps(truth, indent=2) + "\n")
    print(f"wrote {audio_path} and {truth_path} ({DURATION:.3f}s, {BPM} BPM)")


if __name__ == "__main__":
    main()
