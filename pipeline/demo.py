"""Build and serve a disposable synthetic dataset without touching a real crawl."""

import json
import logging
import os
import random
import subprocess
import time
from contextlib import chdir, closing
from pathlib import Path
from tempfile import TemporaryDirectory

from ingest import open_db
from make_sample_stats import match
from publish import _write, publish

ROOT = Path(__file__).resolve().parent.parent


def generate(db: Path) -> None:
    random.seed(17)
    now = int(time.time())
    platforms = ("na1", "euw1", "kr")
    pool = {}
    with closing(open_db(db)) as conn:
        for platform in platforms:
            players = [f"{platform}_player_{i}" for i in range(400)]
            pool[platform] = players
            for puuid in players:
                tier = random.choices(["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND"],
                                      weights=[1, 2, 4, 6])[0]
                conn.execute("INSERT INTO players VALUES (?,?,?,?,?)", (puuid, platform, tier, 0, now))

        for i in range(3000):
            platform = platforms[i % len(platforms)]
            game = match(f"M_{i}")
            info = game["info"]
            members = random.sample(pool[platform], 8)
            game["metadata"]["participants"] = members
            for participant, puuid in zip(info["participants"], members):
                participant["puuid"] = puuid
            # Spread games across two weeks so the Trends view has history.
            info["game_datetime"] = (now - i % 14 * 86400) * 1000
            conn.execute("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?)", (
                game["metadata"]["match_id"], platform, info["game_datetime"], info["game_version"],
                info["tft_set_number"], info["queue_id"], json.dumps(game), now))
        conn.commit()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    with TemporaryDirectory(prefix="hexcall-demo-") as tmp, chdir(tmp):
        db = Path(tmp) / "demo.db"
        generate(db)
        # Both the SQLite file and public/current are relative to this isolated
        # workspace. The Flask process resolves public/current here too.
        build = publish(str(db), tft_set=17)
        manifest_file = build / "manifest.json"
        manifest = json.loads(manifest_file.read_text())
        manifest["is_synthetic"] = True
        for entry in manifest["slices"]:
            entry["label"] = "Demo · " + entry["label"]
        _write(manifest_file, manifest)
        print("Synthetic Set 17 demo. Press Ctrl+C to stop and remove the temporary files.", flush=True)
        env = {k: v for k, v in os.environ.items() if k != "RIOT_API_KEY"}
        run = subprocess.run([str(ROOT / "run-dev.sh"), "--demo", tmp], env=env)
        raise SystemExit(run.returncode)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        raise SystemExit(130)
