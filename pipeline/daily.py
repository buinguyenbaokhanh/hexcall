"""Decide whether HexCall needs new matches, a Pages retry, or no work."""
import argparse
import hashlib
import json
import re
import sys
import time
from itertools import combinations_with_replacement
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data/manifest.json"


def global_sample(manifest):
    return next((row for row in manifest.get("slices", []) if row.get("id") == "global-all"), {})


def plan(current, now, live_url):
    # Both scheduled checks run this decision on current main. If they start
    # late or out of order, the first success still covers the UTC day.
    sample = global_sample(current)
    last = sample.get("last_match_at") or 0
    day_start = now - now % 86400
    if not sample.get("sample_size") or last < day_start or last > now:
        return "crawl"
    try:
        with urlopen(live_url, timeout=15) as response:
            live = global_sample(json.load(response))
        deployed = live.get("last_match_at") or 0
        # A re-aggregation can change a snapshot without changing the newest game.
        same_build = deployed == last and live.get("etag") == sample.get("etag")
        if live.get("sample_size") and (deployed > last or same_build):
            return "skip"
    except (OSError, ValueError, TypeError, AttributeError) as exc:
        print(f"Could not verify the live sample ({exc}). Retrying Pages.", file=sys.stderr)
    # Covers a data commit whose deployment failed. No additional Riot calls.
    return "deploy"


def validate(current, candidate):
    old, new = global_sample(current), global_sample(candidate)
    if not new.get("sample_size") or not new.get("last_match_at") or candidate.get("is_synthetic"):
        raise ValueError("No usable global ranked sample. Keeping the previous publication.")
    last = old.get("last_match_at") or 0
    if new["last_match_at"] < last:
        raise ValueError("The newest ranked game went backwards. Check the match cache and patch.")
    if new["last_match_at"] == last and new["sample_size"] <= old.get("sample_size", 0):
        # A new patch sometimes has too few eligible games to publish yet.
        # Keep the raw games in the cache without relabelling old rankings.
        return "hold"
    return "publish"


def validate_files(directory, candidate):
    """Prevent a failed catalogue or guide fetch from replacing working pages."""
    if str(candidate.get("tft_set")) != "19":
        return

    def load(relative, etag=None):
        path = directory / relative
        try:
            raw = path.read_bytes()
            data = json.loads(raw)
        except (OSError, ValueError) as exc:
            raise ValueError(f"Missing or invalid {relative}") from exc
        if not isinstance(data, dict) or not data:
            raise ValueError(f"Empty or invalid {relative}")
        if etag and hashlib.sha256(raw).hexdigest()[:16] != etag:
            raise ValueError(f"{relative} does not match the publication manifest")
        return data

    # Balance numbers may legitimately be missing just after a patch. The
    # roster, trait tags and planner IDs are still needed to show unlocks.
    champions = load("champion-meta.json")
    load("trait-meta.json")
    load("augment-meta.json")
    codes = json.loads((ROOT / "pipeline/reference/planner-set19.json").read_bytes())["codes"]
    if not codes or not all(champions.get(cid, {}).get("traits") for cid in codes):
        raise ValueError("Incomplete Set 19 roster or missing champion traits")

    # The item export spans multiple sets. Old emblems cannot stand in for
    # today's recipes, even when the component IDs are identical.
    items = load("item-meta.json")
    components = {key for key in items if key.startswith("DA_Component_")}
    pairs = set()
    for key, item in items.items():
        prodigy = key == "TFT_Emblem_CHANGEME" and item.get("name") == "Prodigy Emblem"
        if not prodigy and (not key.startswith("DA_") or re.match(r"DA_(?!19_)\d+_", key)):
            continue
        recipe = item.get("recipe") or []
        if len(recipe) == 2:
            pairs.add(tuple(sorted(part["id"] for part in recipe)))
    expected = set(combinations_with_replacement(sorted(components), 2))
    if len(components) != 10 or not pairs.issuperset(expected):
        raise ValueError("Incomplete Set 19 item recipes")

    for sample in candidate["slices"]:
        sid = sample["id"]
        stats = load(f"{sid}.json", sample["etag"])
        if (stats.get("slice_id") != sid or stats.get("patch") != candidate["patch"]
                or stats.get("tft_set") != candidate["tft_set"]
                or stats.get("sample_size") != sample["sample_size"]
                or stats.get("last_match_at") != sample["last_match_at"]):
            raise ValueError(f"{sid} does not match the publication manifest")
        if not stats.get("comps") or len(stats["comps"]) != sample["comps"]:
            raise ValueError(f"Incomplete rankings for {sid}")
        for sig, comp in stats["comps"].items():
            slug = stats.get("comp_slugs", {}).get(sig)
            if not slug:
                raise ValueError(f"Missing guide for {sid} / {sig}")
            guide = load(f"comps/{sid}/{slug}.json")
            base = guide.get("base") or {}
            units = (base.get("lineup") or {}).get("units")
            if (guide.get("sig") != sig or base.get("boards") != comp.get("n")
                    or not units or units != comp.get("lineup_ids")
                    or not all(cid in champions for cid in units)):
                raise ValueError(f"Incomplete or mismatched guide for {sid} / {sig}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--live-url")
    mode.add_argument("--candidate", type=Path)
    args = parser.parse_args()
    current = json.loads(MANIFEST.read_bytes()) if MANIFEST.exists() else {}
    if args.live_url:
        print(plan(current, int(time.time()), args.live_url))
    else:
        candidate = json.loads(args.candidate.read_bytes())
        decision = validate(current, candidate)
        if decision == "publish":
            validate_files(args.candidate.parent, candidate)
        print(decision)


if __name__ == "__main__":
    main()
