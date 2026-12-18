"""Backfill pairings and Advisor item evidence from the same cached boards."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from aggregate import build_stats
from comp_detail import build_comp_details
from publish import SLICES, _write, guide_summary, slice_scope

HERE = Path(__file__).resolve().parent


def _same_sample(stats, rebuilt):
    if any(rebuilt[k] != stats[k] for k in ("sample_size", "traits", "augments")):
        return False
    if rebuilt["items"].keys() != stats["items"].keys() or rebuilt["comps"].keys() != stats["comps"].keys():
        return False
    for iid, row in rebuilt["items"].items():
        # Older item rows count distinct boards only. Check every reported
        # field before adding the new denominator for holder shares.
        old = stats["items"][iid]
        if "copies" not in old:
            row = {key: value for key, value in row.items() if key != "copies"}
        if old != row:
            return False
    for sig, row in rebuilt["comps"].items():
        # Published comps also contain guide metadata and display labels.
        if any(stats["comps"][sig].get(key) != value for key, value in row.items()):
            return False
    return True


def refresh(db=HERE / "tft.db", data=HERE.parent / "data"):
    if not db.is_file():
        print("No cached match store. The next crawl will publish pairings and item evidence.")
        return

    manifest = json.loads((data / "manifest.json").read_bytes())
    definitions = {s["id"]: s for s in SLICES}
    patch, season = manifest["patch"], manifest["tft_set"]
    # Stage every slice before replacing any file. A cache restored from a
    # different crawl can match one region without matching the others.
    with TemporaryDirectory(dir=data) as tmp, closing(
            sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True)) as conn:
        pending = []
        for part in manifest["slices"]:
            sid = part["id"]
            definition = definitions[sid]
            path = Path(tmp) / f"{sid}.json"
            stats = json.loads((data / path.name).read_bytes())
            filters, _, last = slice_scope(conn, definition, patch, season)
            if ((sid, patch, season) != (stats["slice_id"], stats["patch"], stats["tft_set"])
                    or last is None or last != stats["last_match_at"] or last != part["last_match_at"]):
                print(f"Skipping backfill. Cached matches differ for {sid}.")
                return
            rebuilt = build_stats(conn, **filters)
            if rebuilt["sample_size"] != part["sample_size"] or not _same_sample(stats, rebuilt):
                print(f"Skipping backfill. Cached results differ for {sid}.")
                return
            # Use the publisher's untruncated base-comp evidence. Never infer
            # a per-comp pairing from a champion's sample-wide item counts.
            rows = {}
            build_comp_details(conn, stats["comps"], advisor_items=rows, **filters)
            if rows.keys() != stats["comps"].keys():
                print(f"Skipping backfill. Incomplete comp details for {sid}.")
                return
            updates = {k: rebuilt[k] for k in ("items", "item_holders")}
            if "pairings" not in stats:
                updates["pairings"] = rebuilt["pairings"]
            changed = any(stats.get(k) != v for k, v in updates.items())
            stats.update(updates)
            for sig, items in rows.items():
                uses = guide_summary({}, {}, advisor_items=items)["item_uses"]
                comp = stats["comps"][sig]
                if comp.get("item_uses") != uses:
                    comp["item_uses"] = uses
                    changed = True
            if not changed:
                continue
            part.update(_write(path, stats))
            pending.append(path)

        if pending:
            index = Path(tmp) / "manifest.json"
            _write(index, manifest)
            for path in pending:
                path.replace(data / path.name)
                print(f"Updated pairings and item evidence in {path.name}")
            index.replace(data / index.name)


if __name__ == "__main__":
    refresh()
