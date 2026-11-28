#!/usr/bin/env python3
"""Build REAL sample packs from smpldsnds/drum-abuse-vol3 (GitHub, fast raw downloads).

Selects ~1100 one-shot WAVs across the 25 instrument categories and 37 vintage
drum machines, downloads them in parallel from raw.githubusercontent.com,
normalizes peaks, and emits .beastpack.zip packs grouped by instrument family
into web/public/packs/. Run from the repo root:
    mcp/.venv/bin/python mcp/scripts/build_real_packs.py
"""
from __future__ import annotations

import io
import json
import subprocess
import zipfile
import concurrent.futures
from pathlib import Path

import numpy as np
import soundfile as sf

RAW = "https://raw.githubusercontent.com/smpldsnds/drum-abuse-vol3/main"
REPO = Path(__file__).resolve().parents[2]
OUT_DIR = REPO / "web" / "public" / "packs"
TMP = Path("/tmp/opencode/vol3")
SR = 44100
TARGET_PER_PACK = 300
FAMILIES = {  # instrument category -> pack family
    "kick": "KICKS", "snare": "SNARES", "clap": "SNARES", "rim": "SNARES",
    "hihat-closed": "HATS", "hihat-open": "HATS", "crash": "HATS", "ride": "HATS",
    "cymbal": "HATS",
    "conga": "PERC", "bongo": "PERC", "cowbell": "PERC", "clave": "PERC",
    "cabasa": "PERC", "shaker": "PERC", "tambourine": "PERC", "timbale": "PERC",
    "agogo": "PERC", "guiro": "PERC", "wood-block": "PERC", "whistle": "PERC",
    "tom": "TOMS", "perc": "TOMS", "click": "PERC", "fx": "FX", "unknown": "FX",
}
TMP.mkdir(parents=True, exist_ok=True)


def fetch_json(url: str, to: Path) -> object:
    if not to.exists():
        subprocess.run(["curl", "-s", "-m", "60", "-o", str(to), url], check=True)
    return json.loads(to.read_text())


def main() -> int:
    tree = fetch_json(
        "https://api.github.com/repos/smpldsnds/drum-abuse-vol3/git/trees/main?recursive=1",
        TMP / "tree.json",
    )
    wavs = [n["path"] for n in tree["tree"] if n["path"].endswith(".wav")]
    wavset = set(wavs)
    print(f"tree: {len(wavs)} wavs")

    # tag each wav with its instrument category via instruments/<cat>.json
    by_cat: dict[str, list[str]] = {}
    cats = list(FAMILIES)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(fetch_json, f"{RAW}/instruments/{c}.json", TMP / f"inst-{c}.json"): c
                for c in cats}
        for f in concurrent.futures.as_completed(futs):
            cat = futs[f]
            try:
                data = f.result()
            except Exception as e:  # noqa: BLE001
                print(f"  ! {cat}: {e}")
                continue
            entries = data if isinstance(data, list) else data.get("samples", [])
            for e in entries:
                if isinstance(e, dict):
                    if not str(e.get("file", "")).lower().endswith(".wav"):
                        continue
                    path = f"samples/{e['url_path']}/{e['file']}"
                elif isinstance(e, str):
                    path = e if e.startswith("samples/") else f"samples/{e}"
                    if not path.lower().endswith(".wav"):
                        continue
                else:
                    continue
                if path in wavset:
                    by_cat.setdefault(cat, []).append(path)
    tagged = sum(len(v) for v in by_cat.values())
    print(f"tagged {tagged} wavs across {len(by_cat)} categories")

    # balanced selection: round-robin across families, TARGET_PER_PACK each
    selected: list[tuple[str, str]] = []  # (category, path)
    used_per_family: dict[str, int] = {}
    order = list(by_cat)
    i = 0
    while len(selected) < 4 * TARGET_PER_PACK:
        progressed = False
        for cat in order:
            fam = FAMILIES[cat]
            if used_per_family.get(fam, 0) >= TARGET_PER_PACK:
                continue
            pool = by_cat[cat]
            if i < len(pool):
                selected.append((cat, pool[i]))
                used_per_family[fam] = used_per_family.get(fam, 0) + 1
                progressed = True
                if len(selected) >= 4 * TARGET_PER_PACK:
                    break
        if not progressed:
            break
        i += 1
    print(f"selected {len(selected)} samples: {used_per_family}")

    # parallel download
    def grab(item: tuple[str, str]):
        cat, path = item
        from urllib.parse import quote
        url = f"{RAW}/{quote(path)}"
        dest = TMP / path.replace("/", "_")
        if not dest.exists():
            r = subprocess.run(["curl", "-s", "-m", "120", "-o", str(dest), url])
            if r.returncode != 0 or not dest.exists() or dest.stat().st_size == 0:
                return None
        return cat, path, dest

    got: list[tuple[str, str, Path]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for res in ex.map(grab, selected):
            if res:
                got.append(res)
    print(f"downloaded {len(got)}/{len(selected)}")

    # drop files that are not real PCM wavs (404 pages, html, truncated)
    good: list[tuple[str, str, Path]] = []
    for cat, path, dest in got:
        try:
            head = dest.read_bytes()[:12]
            if not head.startswith(b"RIFF"):
                dest.unlink(missing_ok=True)
                continue
            sf.info(dest)
            good.append((cat, path, dest))
        except Exception:  # noqa: BLE001, PERF203
            dest.unlink(missing_ok=True)
    print(f"valid wavs: {len(good)}/{len(got)}")
    got = good

    # group -> pack
    packs: dict[str, list[tuple[str, str, Path]]] = {}
    for cat, path, dest in got:
        packs.setdefault(FAMILIES[cat], []).append((cat, path, dest))

    total = 0
    for fam, items in packs.items():
        slug = f"drumabuse-{fam.lower()}"
        loops, pads, wavs_out = [], [], {}
        per_machine: dict[str, int] = {}
        for n, (cat, src, dest) in enumerate(items[: TARGET_PER_PACK]):
            data, sr = sf.read(dest, dtype="float32")
            if data.ndim > 1:
                data = data.mean(axis=1)
            if sr != SR:  # naive resample
                k = int(len(data) * SR / sr)
                data = np.interp(np.linspace(0, len(data) - 1, k), np.arange(len(data)), data)
            peak = float(np.max(np.abs(data))) or 1.0
            data = data / peak * 0.9
            machine = src.split("/")[1]
            per_machine[machine] = per_machine.get(machine, 0) + 1
            name = f"da_{machine}_{cat}_{per_machine[machine]:03d}"
            bar = 2.0  # 1-bar loop container at 120 bpm
            buf = np.zeros(int(bar * SR), dtype="float32")
            buf[: len(data)] = data[: len(buf)]
            w = int(0.005 * SR)
            buf[:w] *= np.linspace(0, 1, w)
            buf[-w:] *= np.linspace(1, 0, w)
            bio = io.BytesIO()
            f = sf.SoundFile(bio, mode="w", samplerate=SR, channels=1, subtype="PCM_16", format="WAV")
            f.write((buf * 32767).astype("<i2"))
            f.close()
            rel = f"loops/{name}.wav"
            wavs_out[rel] = bio.getvalue()
            loops.append({"file": rel, "stem": "drums", "section": cat, "bars": 1})
            if n < 6:
                label = f"{machine.split('-')[-1][:4].upper()} {cat[:4].upper()}"
                pads.append({
                    "id": name, "col": 0, "row": n, "label": label,
                    "group": "drums", "kind": "sample", "code": f's("{name}").loopAt(1)',
                    "mode": "oneshot", "quantize": "now", "locked": False,
                    "aiTouched": False, "sampleRef": name, "source": "code",
                })
        manifest = {
            "format": 1, "id": f"da{abs(hash(fam)) % 10**8:08d}12", "slug": slug,
            "title": f"Drum Abuse {fam}", "artist": "smpldsnds / Synth Abuse (CC-credited)",
            "bpm": 120.0, "key": "—", "bars": 1, "duration_s": 2.0,
            "sections": [{"label": "oneshots", "start_bar": 1, "end_bar": 2, "energy": 0.5}],
            "stems": ["drums"], "loops": loops,
            "attribution": "Drum Abuse sample collection — one-shots from 38 vintage drum machines (1982-83); source: github.com/smpldsnds/drum-abuse-vol3",
        }
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        zp = OUT_DIR / f"{slug}.beastpack.zip"
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("pack.json", json.dumps(manifest, indent=1))
            z.writestr("pads.json", json.dumps(pads, indent=1))
            for rel, wav in wavs_out.items():
                z.writestr(rel, wav)
        total += len(loops)
        print(f"  {zp.name}: {len(loops)} samples, {zp.stat().st_size / 1e6:.1f} MB")
    print(f"TOTAL: {total} real samples")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
