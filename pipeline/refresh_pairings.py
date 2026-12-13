"""Backfill pairings from the exact cached ranked sample, without a crawl."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from aggregate import build_stats
from publish import SLICES, _write, slice_scope

HERE = Path(__file__).resolve().parent


def refresh(db=HERE / "tft.db", data=HERE.parent / "data"):
    if not db.is_file():
        print("No cached match store. The next crawl will publish pairings.")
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
            if "pairings" in stats:
                continue
            filters, _, last = slice_scope(conn, definition, patch, season)
            if ((sid, patch, season) != (stats["slice_id"], stats["patch"], stats["tft_set"])
                    or last is None or last != stats["last_match_at"] or last != part["last_match_at"]):
                print(f"Skipping backfill. Cached matches differ for {sid}.")
                return
            rebuilt = build_stats(conn, **filters)
            if (rebuilt["sample_size"] != part["sample_size"]
                    or any(rebuilt[k] != stats[k] for k in ("sample_size", "items", "traits", "augments"))):
                print(f"Skipping backfill. Cached results differ for {sid}.")
                return
            stats["pairings"] = rebuilt["pairings"]
            part.update(_write(path, stats))
            pending.append(path)

        if pending:
            index = Path(tmp) / "manifest.json"
            _write(index, manifest)
            for path in pending:
                path.replace(data / path.name)
                print(f"Added ranked pairings to {path.name}")
            index.replace(data / index.name)


if __name__ == "__main__":
    refresh()
