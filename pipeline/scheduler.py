"""
Scheduler: crawl -> aggregate -> publish, on a loop.

Run this as a systemd service, a Docker container, or a cron entry. It is the
only process that holds your Riot API key.

    export RIOT_API_KEY=RGAPI-...
    python scheduler.py --platforms na1 euw1 kr --interval-hours 6

Cadence
-------
Six hours is a reasonable default. Considerations:
  * Riot's docs note fresh matches are cheaper to look up than old ones, so
    frequent short crawls beat occasional deep backfills.
  * A patch drops roughly every two weeks and invalidates the meta. Detect the
    version change and start a fresh window rather than blending patches --
    mixed-patch stats are actively misleading right after a balance change.
  * A personal key (20 req/s, 100 req/2min) supports a daily crawl of three
    regions' apex ladders -- what .github/workflows/crawl.yml runs. Much more
    depth or frequency than that needs a production key.

Failure policy
--------------
A failed crawl must never take down serving. If crawling raises, the previous
build stays live and the loop retries next cycle -- stale data beats no data.
A failed publish leaves `current` pointing at the last good build.
"""

from __future__ import annotations

import argparse
import json
import logging
import sqlite3
import time
from contextlib import closing
from math import ceil
from pathlib import Path

from ingest import crawl
from publish import (MIN_PATCH_MATCHES, assign_calendar_patches, calendar_patch,
                     current_set, patch_counts, patch_filter, publish)
from providers import PATCH_CALENDAR
from riot_client import RateLimiter

log = logging.getLogger("scheduler")
LOCK = Path("scheduler.lock")
STATE = Path("scheduler_state.json")


class Lock:
    """Stops two schedulers double-spending your rate limit."""

    def __init__(self, path: Path = LOCK, stale_after: int = 3 * 3600):
        self.path, self.stale_after = path, stale_after

    def __enter__(self):
        if self.path.exists():
            age = time.time() - self.path.stat().st_mtime
            if age < self.stale_after:
                raise RuntimeError(
                    f"another scheduler is running (lock {age:.0f}s old). "
                    f"Delete {self.path} if that's wrong.")
            log.warning("clearing stale lock (%.0fs old)", age)
        self.path.write_text(str(time.time()))
        return self

    def __exit__(self, *exc):
        self.path.unlink(missing_ok=True)


def load_state() -> dict:
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def save_state(s: dict) -> None:
    tmp = STATE.with_name(STATE.name + ".tmp")
    tmp.write_text(json.dumps(s, indent=2))
    tmp.replace(STATE)


def supplement_patch(db, calendar, limiters, lookback_days, players_per_tier, matches_per_player, deadline):
    """Fill a new patch's initial gap from Master, only after the normal pass.

    Never expand during rollout, on a cold store or once the regular sample
    clears the switch threshold. All publication checks remain unchanged.
    """
    now = int(time.time())
    patch = calendar_patch(now * 1000, calendar)
    if not patch or not limiters or lookback_days < 1 or time.monotonic() >= deadline:
        return
    target = tuple(map(int, patch.split(".")))
    with closing(sqlite3.connect(db)) as conn:
        if current_set(conn) != target[0]:
            return
        assign_calendar_patches(conn, calendar)
        counts = patch_counts(conn, target[0])
        have = counts.get(target, 0)
        if (not 0 < have < MIN_PATCH_MATCHES or max(counts) != target
                or max(counts.values()) < MIN_PATCH_MATCHES):
            return
        sizes = dict(conn.execute(
            "SELECT platform, COUNT(*) FROM matches WHERE queue_id=1100 AND tft_set=? "
            "AND game_version LIKE ? GROUP BY platform", (target[0], patch_filter(patch))))

    # Only look up IDs from the safe portion of this patch. The publisher
    # still checks each game's version, set and queue independently.
    since = now - now % 86400
    while (since > now - lookback_days * 86400
           and calendar_patch((since - 1) * 1000, calendar) == patch):
        since -= 86400
    # Divide the budget across healthy regions. Leave a small allowance for
    # non-ranked games and missing IDs. No further fallback down the ladder.
    budget = ceil((MIN_PATCH_MATCHES - have) * 1.15)
    log.info("patch %s has %d ranked games, checking Master lobbies (up to %d new lookups total)",
             patch, have, budget)
    # Start with thinner regions and give unused lookups to the others.
    for i, platform in enumerate(sorted(limiters, key=lambda p: sizes.get(p, 0))):
        if budget <= 0 or time.monotonic() >= deadline:
            break
        cap = ceil(budget / (len(limiters) - i))
        try:
            budget -= crawl(platform, ["master"], min(500, 5 * players_per_tier),
                            min(matches_per_player, 8), lookback_days, Path(db),
                            limiter=limiters[platform], min_start=since, max_new=cap,
                            deadline=deadline, allow_fallback=False)
        except Exception:
            budget -= cap
            log.exception("Master backfill failed for %s, keeping collected games", platform)


def cycle(platforms: list[str], tiers: list[str], players_per_tier: int,
          matches_per_player: int, lookback_days: int, db: str,
          tft_set: int | None, comp_names: dict | None, *, refresh_calendar: bool = False) -> int:
    """One crawl + publish pass. Returns how many platforms failed to crawl."""
    state = load_state()
    # The Actions step has 150 minutes. Reserve time for aggregation.
    deadline = time.monotonic() + 120 * 60
    limiters = {}

    failed = 0
    for platform in platforms:
        try:
            limiter = RateLimiter()
            crawl(platform, tiers, players_per_tier, matches_per_player,
                  lookback_days, Path(db), limiter=limiter)
            limiters[platform] = limiter
        except Exception:
            # One region failing must not stop the others or block publishing.
            log.exception("crawl failed for %s -- continuing", platform)
            failed += 1

    if failed == len(platforms):
        return failed

    calendar = None
    if refresh_calendar:
        from patch_schedule import update_schedule
        extra = update_schedule(PATCH_CALENDAR, state.get("calendar", {}))
        state["calendar"] = extra
        calendar = {**extra, **PATCH_CALENDAR}
        save_state(state)
        if (tft_set is None and set(tiers) == {"challenger", "grandmaster"}
                and Path(db).is_file()):
            supplement_patch(db, calendar, limiters, lookback_days, players_per_tier,
                             matches_per_player, deadline)

    # A publication error must reach a one-shot caller, even if collection
    # succeeded. The service loop handles retries at its normal interval.
    out = publish(db, tft_set, comp_names, calendar=calendar)
    state["last_publish"] = int(time.time())
    state["last_build"] = out.name
    log.info("published build %s", out.name)
    save_state(state)
    return failed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--platforms", nargs="+", default=["na1"])
    ap.add_argument("--tiers", nargs="+", default=["challenger", "grandmaster"])
    ap.add_argument("--players-per-tier", type=int, default=100)
    ap.add_argument("--matches-per-player", type=int, default=20)
    ap.add_argument("--lookback-days", type=int, default=3)
    ap.add_argument("--interval-hours", type=float, default=6.0)
    ap.add_argument("--once", action="store_true", help="single cycle, then exit (for cron)")
    ap.add_argument("--refresh-calendar", action="store_true",
                    help="read new TFT patch dates from Riot and cache validated dates")
    ap.add_argument("--db", default="tft.db")
    ap.add_argument("--set", type=int, dest="tft_set")
    ap.add_argument("--comp-names")
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    names = json.loads(Path(args.comp_names).read_text()) if args.comp_names else None

    with Lock():
        while True:
            started = time.time()
            log.info("=== cycle start: %s ===", ", ".join(args.platforms))
            try:
                failed = cycle(args.platforms, args.tiers, args.players_per_tier,
                               args.matches_per_player, args.lookback_days, args.db,
                               args.tft_set, names, refresh_calendar=args.refresh_calendar)
            except Exception:
                if args.once:
                    raise
                log.exception("cycle failed -- retrying at the next interval")
            elapsed = time.time() - started
            log.info("=== cycle done in %.1f min ===", elapsed / 60)

            if args.once:
                if failed == len(args.platforms):
                    raise SystemExit(f"all {failed} platform crawls failed -- check RIOT_API_KEY")
                return
            sleep_for = max(0.0, args.interval_hours * 3600 - elapsed)
            log.info("sleeping %.1f h", sleep_for / 3600)
            time.sleep(sleep_for)


if __name__ == "__main__":
    main()
