"""Decide whether HexCall needs new matches, a Pages retry, or no work."""
import argparse
import json
import sys
import time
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
        print(validate(current, json.loads(args.candidate.read_bytes())))


if __name__ == "__main__":
    main()
