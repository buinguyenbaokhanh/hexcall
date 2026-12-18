"""Retain one patch of public lineups, separate from the new ranked samples."""

import argparse
import json
import re
from pathlib import Path

ARCHIVE = "previous-guides.json"


def _write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _version(manifest):
    # Compare display versions numerically (19.10 follows 19.9). For older
    # sets the TFT label can differ from the raw Riot build number.
    label = manifest.get("patch_label") or manifest.get("patch")
    if isinstance(label, str) and re.fullmatch(r"\d+\.\d+", label):
        return tuple(map(int, label.split(".")))
    return None


def _guides(directory, source):
    guides = {}
    # A comp can span several samples. Keep one complete example from a
    # single sample, preferring global, then the largest other sample.
    for sample in sorted(source["slices"], key=lambda s: (s["id"] != "global-all", -s["sample_size"])):
        sid = sample["id"]
        if not re.fullmatch(r"[a-z0-9-]+", sid):
            raise ValueError("Invalid sample ID")
        stats = json.loads((directory / f"{sid}.json").read_bytes())
        if (stats.get("slice_id") != sid or stats.get("patch") != source["patch"]
                or stats.get("tft_set") != source["tft_set"]):
            raise ValueError(f"Cannot archive mismatched sample {sid}")
        for sig, comp in stats["comps"].items():
            lineup = comp.get("lineup_ids")
            if sig in guides or not lineup or not comp.get("lineup_level"):
                continue
            # 'board' lists popular units, which need not form a real team.
            # Use the exact sampled roster and its code. The item's source
            # is the unit's popular build, never the individual game.
            popular = {u["id"]: u for u in comp.get("board", [])}
            names = stats.get("champion_names", {})
            units = [{
                "id": cid,
                "name": names.get(cid) or popular.get(cid, {}).get("name") or cid,
                "items": popular.get(cid, {}).get("items", [])[:3],
            } for cid in lineup]
            carry = stats.get("comp_shapes", {}).get(sig, {}).get("carry")
            guides[sig] = {
                "name": stats.get("comp_names", {}).get(sig) or sig,
                "sample": sample["label"], "n": comp["n"], "level": comp["lineup_level"],
                "units": units, "carry": carry if carry in lineup else None,
                "code": comp.get("lineup_code"),
            }
    return guides


def previous_guides(directory, candidate):
    manifest = directory / "manifest.json"
    if not manifest.exists() or candidate.get("is_synthetic") or not candidate.get("tft_set"):
        return None
    source = json.loads(manifest.read_bytes())
    if (source.get("is_synthetic") or source.get("tft_set") != candidate["tft_set"]
            or not source.get("patch") or not candidate.get("patch")):
        return None
    if source["patch"] == candidate["patch"]:
        # Daily refresh. Do not replace last patch's guides with yesterday's.
        path = directory / ARCHIVE
        if not path.exists():
            return None
        archive = json.loads(path.read_bytes())
        if (archive.get("tft_set") != candidate["tft_set"]
                or archive.get("patch") != source.get("previous_patch")):
            return None
    else:
        archive = {
            "tft_set": source["tft_set"], "patch": source["patch"],
            "patch_label": source.get("patch_label") or source["patch"],
        }
    old, new = _version(archive), _version(candidate)
    if not old or not new or old >= new:
        return None
    if source["patch"] != candidate["patch"]:
        archive["guides"] = _guides(directory, source)
    return archive if archive.get("guides") else None


def stage(previous, staged):
    """Write only inside the temporary snapshot, before the atomic swap."""
    manifest = staged / "manifest.json"
    candidate = json.loads(manifest.read_bytes())
    archive = previous_guides(previous, candidate)
    path = staged / ARCHIVE
    if archive:
        _write(path, archive)
        candidate["previous_patch"] = archive["patch"]
    else:
        path.unlink(missing_ok=True)
        candidate.pop("previous_patch", None)
    _write(manifest, candidate)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("staged", type=Path)
    args = parser.parse_args()
    stage(args.previous, args.staged)
