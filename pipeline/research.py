"""Personal ranked research collector. Never stage, commit or deploy this database."""
from __future__ import annotations

import argparse
import hashlib
import logging
import os
import sqlite3
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass
from itertools import zip_longest
from pathlib import Path

from ingest import collect_ladder_puuids, open_db, store_match
from riot_client import BudgetExhausted, PLATFORM_TO_REGION, RateLimiter, RiotTFTClient

log = logging.getLogger("research")
PLATFORMS = ("na1", "br1", "euw1", "eun1", "kr", "jp1", "sg2", "vn2", "tw2")
TIERS = ("challenger", "grandmaster", "master")
DAY = 86400
WINDOW = 3 * DAY
RETENTION = 7 * DAY
SCHEMA = """
CREATE TABLE IF NOT EXISTS research_seen (
    match_id TEXT PRIMARY KEY, checked INTEGER NOT NULL, boards INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_research_date ON matches(game_datetime);
"""


@dataclass
class Counts:
    players: int = 0
    duplicates: int = 0
    lookups: int = 0
    ranked: int = 0
    boards: int = 0
    failed: bool = False


def prepare(db: Path, now: int):
    # Never prune a user's ordinary ingestion DB, even with a mistaken --db.
    if db.exists():
        with closing(sqlite3.connect(db)) as conn:
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if tables and "research_seen" not in tables:
                raise ValueError("Use a separate research database")
    cutoff = now - RETENTION
    with closing(open_db(db)) as conn, conn:
        conn.execute("PRAGMA secure_delete=ON")
        conn.executescript(SCHEMA)
        conn.execute("DELETE FROM matches WHERE game_datetime < ?", (cutoff * 1000,))
        conn.execute("DELETE FROM research_seen WHERE checked < ?", (cutoff,))
        return {mid for mid, in conn.execute("SELECT match_id FROM research_seen")}


def seeds(conn, client, platform, cap):
    players = collect_ladder_puuids(client, platform, list(TIERS), cap)
    if not players:
        raise RuntimeError("empty ladder")
    # A position in each ladder suffices for rotation. Player identifiers
    # are only used in memory to request the match lists.
    tiers = defaultdict(list)
    for puuid, tier, _ in players:
        tiers[tier].append(puuid)
    pool = list(dict.fromkeys(p for group in zip_longest(*tiers.values()) for p in group if p))
    offset = conn.execute("SELECT value FROM crawl_state WHERE key=?", (platform,)).fetchone()
    index = int(offset[0]) % len(pool) if offset else 0
    return iter(((index + i + 1) % len(pool), uid)
                for i, uid in enumerate(pool[index:] + pool[:index]))


def board_only(info):
    """Whitelist gameplay fields. Never persist raw responses or player data."""
    rows = []
    for p in info.get("participants", []):
        place = p.get("placement")
        if not isinstance(place, int) or not 1 <= place <= 8:
            continue
        rows.append({
            "placement": place, "level": p.get("level"),
            "units": [{k: u[k] for k in ("character_id", "tier", "rarity", "itemNames") if k in u}
                      for u in p.get("units", [])],
            "traits": [{k: t[k] for k in ("name", "num_units", "style", "tier_current", "tier_total") if k in t}
                       for t in p.get("traits", [])],
        })
    return {"info": {"participants": rows, "queue_id": 1100,
                     "tft_set_number": info.get("tft_set_number"),
                     "game_datetime": info["game_datetime"],
                     "game_version": info.get("game_version")}}


def fetch_player(conn, client, platform, player, limit, seen, lock, counts):
    now = int(time.time())
    offset, puuid = player
    ids = client.match_ids(platform, puuid, count=limit, start_time=now - WINDOW) or []
    counts.players += 1
    # Commit before any network call or quota wait.
    with conn:
        conn.execute("INSERT OR REPLACE INTO crawl_state VALUES (?,?)", (platform, str(offset)))
    for mid in ids:
        fingerprint = hashlib.sha256(mid.encode()).hexdigest()
        with lock:
            if fingerprint in seen:
                counts.duplicates += 1
                continue
            seen.add(fingerprint)
        counts.lookups += 1
        match = client.match(platform, mid)
        if not match:
            continue  # retry missing matches on a later run
        info = match.get("info", {})
        if match.get("metadata", {}).get("match_id", mid) != mid:
            raise ValueError("unexpected match ID")
        dt = info.get("game_datetime") or 0
        if not dt or dt > int(time.time() + 60) * 1000:
            continue
        ranked = info.get("queue_id") == 1100 and dt >= (now - WINDOW) * 1000
        safe = board_only(info) if ranked else None
        n = len(safe["info"]["participants"]) if safe else 0
        # Remember unranked IDs so other ladder players don't waste calls
        # rediscovering those games. Only retain ranked payloads.
        if ranked and not n:
            continue
        with conn:
            if n:
                store_match(conn, platform, fingerprint, safe)
            conn.execute("INSERT INTO research_seen VALUES (?,?,?)", (fingerprint, now, n))
        counts.ranked += int(bool(n))
        counts.boards += n


def worker(region, platforms, db, deadline, cap, limit, seen, lock, counts):
    limiter = RateLimiter(deadline=deadline)
    client = RiotTFTClient(limiter=limiter)
    waiting = deque((p, None) for p in platforms)
    try:
        with closing(sqlite3.connect(db, timeout=30)) as conn:
            while waiting and time.monotonic() < deadline:
                platform, players = waiting.popleft()
                try:
                    if players is None:
                        players = seeds(conn, client, platform, cap)
                    player = next(players, None)
                    if player is None:
                        continue
                    fetch_player(conn, client, platform, player, limit, seen, lock, counts[platform])
                    waiting.append((platform, players))
                except BudgetExhausted:
                    break
                except (RuntimeError, ValueError, TypeError, AttributeError) as exc:
                    # Only log the type. Match and roster data can contain identifiers.
                    log.warning("%s stopped (%s). Continuing healthy platforms.", platform, type(exc).__name__)
                    counts[platform].failed = True
    finally:
        client.session.close()
    log.info("%s finished, %d requests, %d rate-limit responses", region, limiter.requests, limiter.throttles)
    return limiter.requests, limiter.throttles


def coverage(db, now):
    with closing(sqlite3.connect(db)) as conn:
        return {platform: (games, boards) for platform, games, boards in conn.execute("""
            SELECT platform, COUNT(*), SUM(boards)
            FROM matches JOIN research_seen USING(match_id)
            WHERE queue_id=1100 AND game_datetime BETWEEN ? AND ?
            GROUP BY platform""", ((now - WINDOW)*1000, now*1000))}


def collect(db, platforms=PLATFORMS, minutes=60, cap=1000, limit=20):
    groups = defaultdict(list)
    for platform in dict.fromkeys(platforms):
        groups[PLATFORM_TO_REGION[platform]].append(platform)
    if not groups or not 1 <= minutes <= 100 or cap < 1 or not 1 <= limit <= 100:
        raise ValueError("Expected platforms, 1–100 minutes, a positive player cap and 1–100 matches")
    seen = prepare(db, int(time.time()))
    lock = threading.Lock()
    deadline = time.monotonic() + minutes * 60
    counts = {p: Counts() for p in platforms}
    # One sequential stream for every independent match-routing region.
    # All platforms and retries within the same group share the same budget.
    with ThreadPoolExecutor(max_workers=len(groups)) as pool:
        jobs = {region: pool.submit(worker, region, group, db, deadline, cap, limit, seen, lock, counts)
                for region, group in groups.items()}
        requests = {region: job.result() for region, job in jobs.items()}
    return counts, requests, coverage(db, int(time.time()))


def report(counts, requests, window):
    lines = ["## Ranked Research", "",
             "| Platform | Players Checked | Repeats Skipped | New Matches | New Boards | Boards in Last 72h |",
             "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for p, c in counts.items():
        flag = " (partial)" if c.failed else ""
        lines.append(f"| {p.upper()}{flag} | {c.players:,} | {c.duplicates:,} | {c.ranked:,} | {c.boards:,} | {window.get(p,(0,0))[1]:,} |")
    games = sum(g for g, _ in window.values())
    boards = sum(b for _, b in window.values())
    new = sum(c.boards for c in counts.values())
    lines += ["", f"Collected {new:,} new ranked boards. The last 72 hours contain "
              f"{boards:,} placed boards from {games:,} unique ranked games across patches.",
              "", "The research target is 100,000 boards over 72 hours. This run does not update Pages.", ""]
    for region, (attempts, throttles) in requests.items():
        lines.append(f"- {region.upper()} used {attempts:,} requests including retries and received {throttles:,} HTTP 429 responses.")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=Path("tft-research.db"))
    parser.add_argument("--platforms", nargs="+", choices=PLATFORM_TO_REGION, default=PLATFORMS)
    parser.add_argument("--minutes", type=int, default=60)
    parser.add_argument("--players-per-tier", type=int, default=1000)
    parser.add_argument("--matches-per-player", type=int, default=20)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    counts, requests, window = collect(args.db, args.platforms, args.minutes, args.players_per_tier, args.matches_per_player)
    summary = report(counts, requests, window)
    print(summary)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as out:
            print(summary, file=out)
    if not any(c.players and not c.failed for c in counts.values()) or not window:
        raise SystemExit("No healthy ranked sample. Check the Riot key, routing and ladder availability.")


if __name__ == "__main__":
    main()
