"""
Publisher: turns the raw match store into the versioned, sliceable artifacts
the client actually fetches.

WHY THIS LAYER EXISTS
---------------------
The client must never call the Riot API directly:
  * your key would ship in the bundle (against Riot's security policy)
  * rate limits are per-key, so all your users share one 100-req/2min budget
  * a tier list needs thousands of matches -- minutes of crawling, not a
    request/response cycle

So the flow is: crawl on a schedule -> aggregate -> publish immutable JSON ->
client fetches the published file. Every stats site works this way.

SLICES
------
Users want different cuts: "Challenger NA" vs "all ranks EUW". Each cut is a
separate pre-computed file rather than a live query, because aggregation over
a large match table is too slow to do per request. The manifest tells the
client which slices exist.

ATOMIC PUBLISH
--------------
Each build writes to build/<timestamp>/ then flips a `current` symlink. A
client mid-fetch never sees a half-written file, and rolling back is one
symlink change.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import logging
import os
import re
import shutil
import sqlite3
import time
from collections import Counter
from pathlib import Path

from aggregate import build_stats
from guide_archive import ARCHIVE, previous_guides
from comp_detail import build_comp_details, slug
from static_data import team_planner_codes, team_planner_code
from trends import build_trends
from calendar import timegm

from providers import EXTENDED_ROLLOUTS, PATCH_NAMES, PATCH_CALENDAR

log = logging.getLogger("publish")

PUBLIC_DIR = Path("public")
BUILD_DIR = PUBLIC_DIR / "builds"
CURRENT = PUBLIC_DIR / "current"

# Which cuts to precompute. Add rows as your match volume supports them --
# a slice with too few matches produces noisy stats, so check sample_size
# in the manifest before exposing a new one in the UI.
SLICES = [
    {"id": "global-all",     "label": "All regions, all ranks",  "platform": None, "tiers": None},
    {"id": "global-apex",    "label": "Challenger + GM",         "platform": None, "tiers": ["CHALLENGER", "GRANDMASTER"]},
    {"id": "na1-apex",       "label": "NA Challenger + GM",      "platform": "na1", "tiers": ["CHALLENGER", "GRANDMASTER"]},
    {"id": "euw1-apex",      "label": "EUW Challenger + GM",     "platform": "euw1", "tiers": ["CHALLENGER", "GRANDMASTER"]},
    {"id": "kr-apex",        "label": "KR Challenger + GM",      "platform": "kr", "tiers": ["CHALLENGER", "GRANDMASTER"]},
    {"id": "sg2-apex",       "label": "SG Challenger + GM",      "platform": "sg2", "tiers": ["CHALLENGER", "GRANDMASTER"]},
    # Platforms sharing a match API route remain distinct samples.
    *({"id": f"{platform}-all", "label": f"{label}, all ranks", "platform": platform, "tiers": None}
      for platform, label in (("sg2", "SG"), ("na1", "NA"), ("euw1", "EUW"),
                              ("kr", "KR"), ("jp1", "JP"), ("vn2", "VN"),
                              ("br1", "BR"), ("tw2", "TW"), ("eun1", "EUNE"))),
]

MIN_SAMPLE_TO_PUBLISH = 4000  # participants; below this the slice is noise

# Comps a slice must actually produce before it is worth showing.
#
# The participant floor above is necessary but not sufficient: a comp needs
# MIN_SAMPLES_COMP (200) boards of its own, so a slice can clear 4,000
# participants and still resolve only two or three comps once they are spread
# across a diverse meta. That has happened to every regional and apex slice
# here -- sg2-all published 5,048 boards and 2 comps, global-apex 4,583 and 3.
#
# A two-row tier list is worse than no tab: it looks broken, and anyone acting
# on it is reading a meta that does not exist. Five is the point where the list
# covers the top of the meta rather than a fragment of it -- measured on this
# store, that lands around 6,000 participants, so a slice held back here is
# usually days rather than architecture away from returning.
MIN_COMPS_TO_PUBLISH = 5

# Units summarised onto each comp row in the slice payload. A TFT board caps at
# 10ish, and the row only needs enough to be recognisable.
BOARD_UNITS = 10


# game_version is free-form and its shape differs by platform. Live matches
# report the full build banner:
#     "Linux Version 16.16.804.9184 (Aug 10 2026/16:13:14) [PUBLIC] <Releases/16.16>"
# while the synthetic fixtures use the older short form "Version 17.8.700.1234".
# Stripping a literal "Version " prefix and splitting on dots only works for the
# second, and silently yields "Linux 16.16" for the first -- which then builds a
# LIKE pattern matching no rows at all, so a crawl of real matches publishes
# nothing and any leftover fixture data takes over the build. Pull the first
# major.minor pair out instead, which both forms contain.
_PATCH_RE = re.compile(r"(\d+)\.(\d+)")


# Matches a patch needs before the build switches to it.
#
# Measured against the store rather than picked: a comp needs
# MIN_SAMPLES_COMP (200) boards to be published at all, and comps clear that
# floor roughly linearly with sample. On this data 4,000 participants yields 2
# comps, 5,300 yields 4, and 7,900 yields 9 -- so a tier list only becomes worth
# reading somewhere near 8,000 participants, which is about 1,200 matches at the
# ~6.7 ranked boards per match the crawl actually stores.
#
# The failure this prevents is specific: a fresh patch clears
# MIN_SAMPLE_TO_PUBLISH (a slice-level check) long before it can support a comp
# list, so the slice publishes successfully with three comps in it.
MIN_PATCH_MATCHES = 1200


def current_set(conn: sqlite3.Connection, min_matches: int = 200) -> int | None:
    """The newest set the store holds enough of to build from.

    Hardcoding the set number meant every publish after a rollover filtered out
    the entire live game: the flag still said 17 while the API had moved to 18.
    Gated on sample for the same reason the patch is -- the first matches of a
    new set arrive while the previous one still holds all the data worth
    publishing, and switching on the first sighting would empty the site.
    """
    counts: dict[int, int] = {}
    for tft_set, n in conn.execute(
            "SELECT tft_set, COUNT(*) FROM matches WHERE queue_id = 1100 AND tft_set IS NOT NULL "
            "GROUP BY tft_set"):
        counts[int(tft_set)] = n
    if not counts:
        return None
    for s in sorted(counts, reverse=True):
        if counts[s] >= min_matches:
            return s
    return max(counts, key=lambda k: (counts[k], k))


def slice_scope(conn, sd, patch, tft_set):
    """Keep rank observations within this sample's region and collection window."""
    filters = {"tft_set": tft_set}
    where = ["queue_id = 1100", "tft_set = ?"]
    params = [tft_set]
    if patch:
        filters["game_version_like"] = patch_filter(patch)
        where.append("game_version LIKE ?")
        params.append(filters["game_version_like"])
    if sd.get("platform"):
        filters["platform"] = sd["platform"]
        where.append("platform = ?")
        params.append(sd["platform"])

    selected = " FROM matches WHERE " + " AND ".join(where)
    last_match = conn.execute("SELECT MAX(game_datetime)" + selected, params).fetchone()[0]
    # A player may have a Challenger observation from before the season reset.
    # Only describe players on the sampled boards whose ladder was checked
    # during this set. The next set's first ranked match bounds late backfills.
    rows = conn.execute("""
        WITH games AS (SELECT platform, raw, game_datetime, fetched_at""" + selected + """),
        windows AS (
            SELECT platform, MIN(game_datetime)/1000 AS first_game,
                   MAX(fetched_at) AS last_fetch FROM games GROUP BY platform
        ), newer_sets AS (
            SELECT platform, MIN(game_datetime) AS first_game FROM matches
            WHERE queue_id=1100 AND tft_set > ? GROUP BY platform
        ), seeds AS (
            SELECT p.puuid, p.platform, p.tier FROM players p JOIN windows w USING(platform)
            LEFT JOIN newer_sets n USING(platform)
            WHERE p.seen_at BETWEEN w.first_game AND w.last_fetch
              AND (n.first_game IS NULL OR n.first_game > p.seen_at*1000)
        )
        SELECT s.puuid, s.tier, MAX(g.game_datetime)
        FROM games g JOIN json_each(g.raw, '$.metadata.participants') member
        JOIN seeds s ON s.puuid=member.value AND s.platform=g.platform
        GROUP BY s.puuid, s.tier
    """, [*params, tft_set]).fetchall()
    if sd.get("tiers"):
        rows = [r for r in rows if r[1] in sd["tiers"]]
        # The player table can span multiple patches even with a fresh set
        # cache. Rank the same players used for the population and timestamp.
        filters["puuid_filter"] = {r[0] for r in rows}
        last_match = max((r[2] for r in rows), default=None)
    tiers = Counter(tier for _, tier, _ in rows if tier)
    return filters, dict(tiers), last_match // 1000 if last_match else None


def _set_clause(tft_set: int | None) -> tuple[str, tuple]:
    return (" AND tft_set = ?", (tft_set,)) if tft_set is not None else ("", ())


def patch_counts(conn: sqlite3.Connection,
                 tft_set: int | None = None) -> dict[tuple[int, int], int]:
    """Count the ranked matches eligible for a build, optionally within one set."""
    clause, params = _set_clause(tft_set)
    counts: dict[tuple[int, int], int] = {}
    for gv, n in conn.execute(
            "SELECT game_version, COUNT(*) FROM matches "
            f"WHERE queue_id = 1100 AND game_version IS NOT NULL{clause} GROUP BY game_version", params):
        m = _PATCH_RE.search(gv)
        if not m:
            continue
        key = (int(m.group(1)), int(m.group(2)))
        counts[key] = counts.get(key, 0) + n
    return counts


def current_patch(conn: sqlite3.Connection,
                  min_matches: int = MIN_PATCH_MATCHES,
                  tft_set: int | None = None) -> str | None:
    """The newest patch that holds enough matches to publish a usable build.

    Newest rather than most-sampled, but gated on sample. Un-gated "newest"
    switches the moment the first game on a new patch is crawled, and for the
    day or two that follows the build is technically current and practically
    useless -- the last flip published three comps where the previous patch
    supported twenty-three.

    Blending the two patches instead is not an option: measured across this
    store, 24 of 61 units moved by more than noise between 16.15 and 16.16, and
    a blend put 23 of 63 units in the wrong tier -- including calling the
    patch's biggest winner a B when it was an S. The error is small on average
    and lands almost entirely on the units a patch actually changed, which are
    exactly the ones a tier list exists to report.

    So: publish the previous patch, correctly labelled, until the new one can
    stand on its own. If nothing clears the floor -- a fresh store, or the first
    crawl of a new set -- fall back to the best-sampled patch so the build
    produces something rather than refusing.

    Pass tft_set whenever the build is pinned to one. Counted across the whole
    store, the first days of a new set lose to the old set's last patch: a
    store holding thousands of 16.16 (Set 17) matches and a few hundred on Set
    18 returns 16.16, the build then filters to "Set 18 AND 16.16", matches
    zero rows, and publishes nothing until one Set 18 patch clears the floor on
    its own -- the fallback below never gets a chance to run.
    """
    counts = patch_counts(conn, tft_set)
    if not counts:
        return None
    for key in sorted(counts, reverse=True):
        if counts[key] >= min_matches:
            return f"{key[0]}.{key[1]}"
    best = max(counts, key=lambda k: (counts[k], k))
    return f"{best[0]}.{best[1]}"


def patch_filter(patch: str) -> str:
    """LIKE pattern matching a patch in either game_version shape."""
    return f"%Version {patch}.%"


# Calendar-assigned patches are written into the game_version column in the
# same "Version X.Y." shape the client used to report, so every existing
# consumer -- patch_counts, patch_filter, the prune -- reads them unchanged. The
# raw match JSON keeps what the client actually sent.
CALENDAR_PREFIX = "Calendar Version "
UNASSIGNED = "Unassigned (patch rollout window or past the calendar)"

# A patch rolls out region by region: the Asian servers take it during their
# morning, which is the previous evening in UTC, and the Americas last. Games
# from this window around each listed date could be on either patch.
ROLLOUT_BEFORE_S = 12 * 3600
ROLLOUT_AFTER_S = 24 * 3600
# Stop at this limit even inside a gap in the hand-maintained calendar.
CALENDAR_MAX_PATCH_DAYS = 16


def _calendar_starts(table: dict[str, str]) -> list[tuple[float, str]]:
    """[(UTC epoch seconds of the listed date, patch)], oldest first."""
    return sorted((timegm(time.strptime(d, "%Y-%m-%d")), p) for p, d in table.items())


def calendar_patch(game_datetime_ms: int | None,
                   table: dict[str, str] | None = None) -> str | None:
    """The patch a match was played on, from when it was played, or None.

    None inside a rollout window, before the first entry, or too long after
    the last one -- an unassigned match is left out of every patch rather than
    risk putting it in the wrong one.
    """
    starts = _calendar_starts(PATCH_CALENDAR if table is None else table)
    return _patch_at(game_datetime_ms, starts)


def _patch_at(game_datetime_ms: int | None, starts: list[tuple[float, str]]) -> str | None:
    if not game_datetime_ms:
        return None
    t = game_datetime_ms / 1000
    for start, patch in reversed(starts):
        if t < start - ROLLOUT_BEFORE_S:
            continue
        # Recent Tuesday releases span two dates across the sampled regions.
        extended = patch in EXTENDED_ROLLOUTS or (patch not in PATCH_CALENDAR and time.gmtime(start).tm_wday == 1)
        rollout_end = start + ROLLOUT_AFTER_S + (86400 if extended else 0)
        if t < rollout_end or t >= start + CALENDAR_MAX_PATCH_DAYS * 86400:
            return None
        return patch
    return None


def assign_calendar_patches(conn: sqlite3.Connection, calendar: dict[str, str] | None = None) -> None:
    """Give matches whose client reported no version a patch from the calendar.

    Re-derived every run for every match without a real version, so editing
    PATCH_CALENDAR (a new patch, a corrected date) takes effect on the next
    publish without re-crawling.
    """
    rows = conn.execute(
        "SELECT match_id, game_datetime, game_version, tft_set FROM matches "
        "WHERE game_version IS NULL OR game_version NOT GLOB '*[0-9].[0-9]*' "
        f"OR game_version LIKE '{CALENDAR_PREFIX}%'").fetchall()
    if not rows:
        return
    updates, assigned, late = [], Counter(), 0
    starts = _calendar_starts(calendar or PATCH_CALENDAR)
    cutoff = starts[-1][0] + CALENDAR_MAX_PATCH_DAYS * 86400 if starts else None
    for mid, dt, old, tft_set in rows:
        patch = _patch_at(dt, starts)
        # Regions transition separately. Never relabel a previous set's
        # matches as the new set, even when the calendar suggests it.
        if patch and patch.partition(".")[0] != str(tft_set):
            patch = None
        new = f"{CALENDAR_PREFIX}{patch}.0" if patch else UNASSIGNED
        if patch:
            assigned[patch] += 1
        elif dt and cutoff and dt / 1000 >= cutoff:
            late += 1
        if new != old:
            updates.append((new, mid))
    conn.executemany("UPDATE matches SET game_version = ? WHERE match_id = ?", updates)
    conn.commit()
    log.info("calendar patches for %d unversioned matches: %s, %d unassigned",
             len(rows), dict(sorted(assigned.items())), len(rows) - sum(assigned.values()))
    if late:
        log.warning("%d matches are more than %d days past the newest patch in "
                    "PATCH_CALENDAR (%s) -- add the next patch's date in providers.py",
                    late, CALENDAR_MAX_PATCH_DAYS, starts[-1][1])


def auto_comp_name(shape: dict, resolver) -> str | None:
    """Name the whole trait/carry family, across all observed trait counts."""
    if not resolver:
        return None
    traits, carry = shape.get("traits") or [], shape.get("carry")
    if not traits:
        return None
    trait_id, _ = traits[0]
    trait_name = resolver.trait(trait_id)
    carry_name = resolver.champion(carry) if carry else ""
    return " ".join(x for x in (trait_name, carry_name) if x).strip()


# A unit is treated as a reroll target when it hits 3-star on at least this
# share of the comp's boards. Well below half on purpose: a comp only manages
# the 3-star some of the time, but rerolling for it is still the plan.
REROLL_STAR_SHARE = 0.30


def _lineup_code(base: dict, planner_codes: dict[str, int], tft_set: int) -> str | None:
    """Encode the exact positioning sample, preserving its unit order."""
    lineup = base.get("lineup")
    ids = lineup.get("units") if isinstance(lineup, dict) else None
    # The legacy encoder can skip unknown units or truncate a long board.
    # In either case the imported team would differ from the positioning tab.
    if (not isinstance(ids, list) or not 0 < len(ids) <= BOARD_UNITS
            or any(not isinstance(cid, str) or not planner_codes.get(cid) for cid in ids)
            or len(set(ids)) != len(ids)):
        return None
    return team_planner_code(ids, planner_codes, tft_set)


def guide_summary(base: dict, shape: dict, *, advisor_items: list[dict] | None = None) -> dict:
    """Expose the sampled roster and observed item holders without loading each guide.

    A fresh publish includes all qualifying rows. Existing guide documents can
    still supply their limited top items. Holder shares can total less than one
    because low-sample holders count toward the denominator but are not listed.
    """
    result = {
        "item_uses": {
            item["id"]: {
                "n": item["n"], "avg": item["avg"],
                "holders": [{k: holder[k] for k in ("id", "n", "share", "avg")}
                            for holder in item.get("holders", [])],
            }
            for item in (advisor_items if advisor_items is not None else base.get("top_items", []))
        },
    }
    lineup = base.get("lineup") or {}
    if lineup.get("units") and lineup.get("level"):
        result["lineup_ids"] = lineup["units"]
        result["lineup_level"] = lineup["level"]

    # A trait's overall presence includes several counts. Report the exact
    # modal count only when it cleared the detail's sample floor.
    if shape.get("traits"):
        trait_id, count = shape["traits"][0]
        trait = next((t for t in base.get("traits", []) if t["name"] == trait_id), None)
        if trait:
            level = next((r for r in trait.get("levels", []) if r["units"] == count), None)
            if level:
                result["main_trait"] = {
                    "id": trait_id, "name": trait.get("display") or trait_id,
                    "units": count, "n": level["n"], "share": level["pct"],
                }
    return result


def comp_profile(base: dict) -> dict:
    """The measured characteristics an augment can be matched against.

    Everything here comes from the aggregation, not from judgement: the level
    the comp actually finishes on, the units it actually 3-stars, how many
    items its carry actually ends up holding. The client pairs these with what
    an augment says it does, which is the only honest way to answer "does this
    augment fit this comp" when the match API records no augments at all.
    """
    levels = base.get("level_curve") or []
    modal_level = max(levels, key=lambda r: r["pct"])["level"] if levels else None

    three_stars = [u.get("name") or u["id"] for u in base.get("units", [])
                   if float((u.get("stars") or {}).get("3", {}).get("pct") or 0) >= REROLL_STAR_SHARE]

    counts = base.get("item_count_curve") or []
    carry_items = max(counts, key=lambda r: r["n"])["items"] if counts else None

    carry = (base.get("carries") or [{}])[0]
    return {
        "finish_level": modal_level,
        "reroll": bool(three_stars),
        "three_stars": three_stars,
        "carry_items": carry_items,
        "carry": carry.get("id"),
        "trait_ids": [t["name"] for t in base.get("traits", [])],
        "champion_ids": [u["id"] for u in base.get("units", [])],
    }


def name_comps(shapes: dict, overrides: dict | None, resolver) -> dict:
    """{signature: display name}, hand-written entries winning over derived ones.

    Distinct IDs can share a display label. Prefer the second trait to
    distinguish these, then a suffix when that still leaves a collision.
    """
    names = dict(overrides or {})
    derived: dict[str, str] = {}
    for sig, shape in shapes.items():
        if sig in names:
            continue
        name = auto_comp_name(shape, resolver)
        if name:
            derived[sig] = name

    counts = Counter(derived.values())
    used = set(names.values())
    for sig in sorted(derived):
        name = derived[sig]
        if counts[name] > 1 or name in used:
            traits = shapes[sig].get("traits") or []
            if len(traits) > 1 and resolver:
                name = f"{name} ({resolver.trait(traits[1][0])})"
        candidate = name
        suffix = 2
        while candidate in used:
            candidate = f"{name} ({suffix})"
            suffix += 1
        names[sig] = candidate
        used.add(candidate)
    return names


def build_slice(conn: sqlite3.Connection, slice_def: dict, patch: str | None,
                tft_set: int | None, resolver=None, comp_names: dict | None = None, scope=None) -> dict:
    filters, tiers, last_match = scope or slice_scope(conn, slice_def, patch, tft_set)
    coverage = Counter()
    stats = build_stats(conn, boards_by_platform=coverage, **filters)
    stats.update(tft_set=tft_set, last_match_at=last_match,
                 population={"tiers": tiers, "boards_by_platform": dict(sorted(coverage.items()))})

    stats["slice_id"] = slice_def["id"]
    stats["slice_label"] = slice_def["label"]
    stats["patch"] = patch
    # What players call this patch, when someone has told us. The build number
    # is accurate but not the label anyone else uses.
    stats["patch_label"] = PATCH_NAMES.get(patch, patch)
    stats["patch_build"] = patch
    stats["patch_source"] = patch_source(conn, patch, tft_set)
    stats["generated_at"] = int(time.time())
    stats["comp_names"] = name_comps(stats.get("comp_shapes", {}), comp_names, resolver)
    carry_ids = {sig.partition(" :: ")[2] for sig in stats["comps"]} - {""}
    # Union with stats["champions"]/unit_items keys: a champion can be common
    # enough to have its own stat line (or item builds) without ever being the
    # detected carry of a published comp -- most enablers and off-meta units.
    champ_ids = carry_ids | set(stats["champions"]) | set(stats["unit_items"])
    # Champions referenced by the item-holder rows too, so the Items tab can
    # draw a portrait for every "best holder" it lists.
    champ_ids |= {h["champion"] for rows in stats["item_holders"].values() for h in rows}
    item_ids = set(stats["items"]) | {i for b in stats["unit_items"].values()
                                      for r in b for i in r["items"]}

    if resolver:
        stats["augment_names"] = {a: resolver.augment(a) for a in stats["augments"]}
        stats["augment_icons"] = {a: resolver.icon_url("augments", a) for a in stats["augments"]}
        stats["champion_names"] = {c: resolver.champion(c) for c in champ_ids}
        stats["champion_icons"] = {c: resolver.champion_portrait(c) for c in champ_ids}
        stats["item_names"] = {i: resolver.item(i) for i in item_ids}
        stats["item_icons"] = {i: resolver.item_icon(i) for i in item_ids}
        # Trait display names. The Traits tab reads them from trait-meta, but
        # the review runs server-side against the slice alone and would
        # otherwise label a player's main trait "TFT17_DarkStar".
        stats["trait_names"] = {t: resolver.trait(t) for t in stats["traits"]}
        for cid, builds in stats["unit_items"].items():
            for b in builds:
                b["names"] = [resolver.item(i) for i in b["items"]]
                b["icons"] = [resolver.item_icon(i) for i in b["items"]]
    else:
        from static_data import prettify_id
        stats["augment_names"] = {a: prettify_id(a) for a in stats["augments"]}
        stats["augment_icons"] = {}
        stats["champion_names"] = {c: prettify_id(c) for c in champ_ids}
        stats["champion_icons"] = {}
        stats["item_names"] = {i: prettify_id(i) for i in item_ids}
        stats["item_icons"] = {}
        for cid, builds in stats["unit_items"].items():
            for b in builds:
                b["names"] = [prettify_id(i) for i in b["items"]]
                b["icons"] = [None for _ in b["items"]]
    return stats


def _write(path: Path, payload: dict) -> dict:
    """Writes both plain and gzipped copies; returns size/hash metadata."""
    raw = json.dumps(payload, separators=(",", ":")).encode()
    path.write_bytes(raw)
    with gzip.open(path.with_suffix(".json.gz"), "wb", compresslevel=9) as f:
        f.write(raw)
    return {
        "bytes": len(raw),
        "gzip_bytes": path.with_suffix(".json.gz").stat().st_size,
        "etag": hashlib.sha256(raw).hexdigest()[:16],
    }


def patch_source(conn: sqlite3.Connection, patch: str | None, tft_set: int | None = None) -> str | None:
    """"build" when the client reported the patch, "calendar" when it was
    assigned from PATCH_CALENDAR -- so the UI can say which it is showing."""
    if not patch:
        return None
    clause, params = _set_clause(tft_set)
    hit = conn.execute("SELECT 1 FROM matches WHERE queue_id = 1100 AND game_version LIKE ?"
                       + clause + " LIMIT 1", (f"{CALENDAR_PREFIX}{patch}.%", *params)).fetchone()
    return "calendar" if hit else "build"


def _explain_missing_patch(conn: sqlite3.Connection, tft_set: int | None) -> None:
    """Log why no patch could be read, with what the parser was given.

    Only info-level version fields are logged, never participants.
    """
    clause, params = _set_clause(tft_set)
    n = conn.execute("SELECT COUNT(*) FROM matches WHERE 1=1" + clause, params).fetchone()[0]
    if not n:
        return
    versions = [v for (v,) in conn.execute(
        "SELECT DISTINCT game_version FROM matches WHERE 1=1" + clause + " LIMIT 5", params)]
    row = conn.execute("SELECT raw FROM matches WHERE 1=1" + clause + " LIMIT 1",
                       params).fetchone()
    info = json.loads(row[0]).get("info", {}) if row else {}
    version_like = {k: v for k, v in info.items()
                    if any(w in k.lower() for w in ("version", "patch", "build"))}
    log.warning("no ranked patch readable from %d stored matches. "
                "game_version values: %r; version-like info fields: %r; info keys: %s",
                n, versions, version_like, sorted(info))


def publish(db_path: str = "tft.db", tft_set: int | None = None,
            comp_names: dict | None = None, keep_builds: int = 5,
            patch: str | None = None, asset_version: str | None = None,
            calendar: dict[str, str] | None = None) -> Path:
    conn = sqlite3.connect(db_path)
    if tft_set is None:
        tft_set = current_set(conn)
    if tft_set is None:
        raise RuntimeError("no ranked set in the match store")
    assign_calendar_patches(conn, calendar)
    forced = patch is not None
    patch = patch or current_patch(conn, tft_set=tft_set)
    if patch:
        # Which patch was chosen and why. A build silently one patch behind is
        # the kind of thing you only notice after acting on it, so the newer
        # patch and how close it is to taking over are logged every run.
        counts = patch_counts(conn, tft_set)
        clause, params = _set_clause(tft_set)
        n_patch = conn.execute("SELECT COUNT(*) FROM matches WHERE queue_id = 1100 AND game_version LIKE ?" + clause,
                               (patch_filter(patch), *params)).fetchone()[0]
        n_all = conn.execute("SELECT COUNT(*) FROM matches WHERE queue_id = 1100" + clause,
                             params).fetchone()[0]
        log.info("building for patch %s%s: %d of %d stored %smatches (%.0f%%)",
                 patch, " (forced)" if forced else "", n_patch, n_all,
                 f"Set {tft_set} " if tft_set is not None else "",
                 100 * n_patch / max(n_all, 1))

        newest = max(counts, default=None)
        if newest and f"{newest[0]}.{newest[1]}" != patch:
            have = counts[newest]
            log.warning(
                "patch %d.%d is newer but has only %d matches (need %d) -- holding on %s. "
                "%d more matches to switch.",
                newest[0], newest[1], have, MIN_PATCH_MATCHES, patch,
                MIN_PATCH_MATCHES - have)
    else:
        _explain_missing_patch(conn, tft_set)
        raise RuntimeError(f"no ranked patch for Set {tft_set} — check PATCH_CALENDAR before publishing")
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    out = BUILD_DIR / stamp
    out.mkdir(parents=True, exist_ok=True)

    try:
        from static_data import load_all, NameResolver
        resolver = NameResolver(load_all(asset_version))
    except Exception as e:  # noqa: BLE001
        log.warning("Data Dragon unavailable (%s); falling back to ID prettifier", e)
        resolver = None

    try:
        planner_codes = team_planner_codes(tft_set)
    except Exception:
        log.exception("team planner codes unavailable; comps ship without share codes")
        planner_codes = {}

    manifest = {"generated_at": int(time.time()), "patch": patch,
                "patch_label": PATCH_NAMES.get(patch, patch) if patch else None,
                "patch_source": patch_source(conn, patch, tft_set),
                "tft_set": tft_set, "slices": []}

    champion_meta = {}
    if resolver:
        try:
            from static_data import build_champion_meta
            champion_meta = build_champion_meta(resolver, tft_set, patch=patch)
        except Exception:
            log.exception("champion catalogue unavailable for this build")
    playable_ids = set(champion_meta)

    # Global samples already count eligible boards per server. Skip a
    # regional pass when even the full matching cohort falls below the floor.
    coverage_by_tiers = {}
    for sd in SLICES:
        cohort = tuple(sd.get("tiers") or ())
        counts = coverage_by_tiers.get(cohort)
        if sd.get("platform") and counts is not None and counts.get(sd["platform"], 0) < MIN_SAMPLE_TO_PUBLISH:
            continue
        scope = slice_scope(conn, sd, patch, tft_set)
        filters = scope[0]
        if sd.get("tiers") and not filters["puuid_filter"]:
            continue
        try:
            stats = build_slice(conn, sd, patch, tft_set, resolver, comp_names, scope)
        except Exception as e:  # noqa: BLE001
            log.exception("slice %s failed: %s", sd["id"], e)
            continue

        if not sd.get("platform"):
            coverage_by_tiers[cohort] = stats["population"]["boards_by_platform"]
        if stats["sample_size"] < MIN_SAMPLE_TO_PUBLISH:
            log.warning("skipping %s: only %d participants (need %d)",
                        sd["id"], stats["sample_size"], MIN_SAMPLE_TO_PUBLISH)
            continue

        if len(stats["comps"]) < MIN_COMPS_TO_PUBLISH:
            log.warning("skipping %s: %d participants cleared the floor but only "
                        "resolved %d comps (need %d) -- the sample is spread too "
                        "thin to rank",
                        sd["id"], stats["sample_size"], len(stats["comps"]),
                        MIN_COMPS_TO_PUBLISH)
            continue

        # Per-comp build detail lives in its own file and is fetched on demand,
        # so the main slice payload stays small.
        detail_filters = {k: v for k, v in filters.items()}
        published = {sig: {"name": stats["comp_names"].get(sig, sig)} for sig in stats["comps"]}
        advisor_items = {}
        try:
            details = build_comp_details(conn, published, resolver, playable_ids=playable_ids,
                                         advisor_items=advisor_items, **detail_filters)
        except Exception:
            log.exception("comp detail failed for %s; publishing without it", sd["id"])
            details = {}
        if details:
            ddir = out / "comps" / sd["id"]
            ddir.mkdir(parents=True, exist_ok=True)
            for cslug, doc in details.items():
                _write(ddir / f"{cslug}.json", doc)
            stats["comp_slugs"] = {sig: slug(sig) for sig in stats["comps"]}

            # Lift a compact board summary into the slice payload so the comp
            # LIST can show its units and traits without fetching one detail
            # file per row. The full detail stays on demand; this is only what
            # a row needs to be recognisable at a glance.
            for sig in stats["comps"]:
                doc = details.get(slug(sig))
                if not doc:
                    continue
                base = doc.get("base", {})
                stats["comps"][sig].update(guide_summary(
                    base, stats["comp_shapes"].get(sig, {}), advisor_items=advisor_items.get(sig)))
                carry_id = (base.get("carries") or [{}])[0].get("id")
                stats["comps"][sig]["board"] = [
                    {"id": u["id"], "name": u.get("name"), "icon": u.get("icon"),
                     "play_rate": u.get("play_rate"),
                     "carry": u["id"] == carry_id,
                     # Most common star level reached, so a row can show 2* vs
                     # 3* the way the game does -- it's the difference between
                     # a reroll board and a standard one.
                     "star": max(u.get("stars", {}).items(),
                                 key=lambda kv: kv[1]["pct"], default=("2", None))[0],
                     "items": (u.get("builds") or [{}])[0].get("items", [])[:3],
                     "item_icons": (u.get("builds") or [{}])[0].get("icons", [])[:3]}
                    for u in base.get("units", [])[:BOARD_UNITS]
                ]
                stats["comps"][sig]["traits"] = base.get("traits", [])[:6]
                stats["comps"][sig]["levels"] = base.get("level_curve", [])
                stats["comps"][sig]["profile"] = comp_profile(base)
                # Share code for the in-game Team Planner. Carry first so the
                # unit the comp is built around lands in the first slot.
                if planner_codes:
                    board = stats["comps"][sig]["board"]
                    ordered = ([u["id"] for u in board if u.get("carry")]
                               + [u["id"] for u in board if not u.get("carry")])
                    code = team_planner_code(ordered, planner_codes, tft_set)
                    if code:
                        stats["comps"][sig]["team_code"] = code
                    lineup_code = _lineup_code(base, planner_codes, tft_set)
                    if lineup_code:
                        stats["comps"][sig]["lineup_code"] = lineup_code
            log.info("  %d comp detail docs for %s", len(details), sd["id"])

        # Trends run over the same population as the slice but across patches,
        # so they're built from the slice's filters minus the patch. The place
        # change goes into the slice payload rather than the trend file: every
        # tier list column wants it, and a table shouldn't have to fetch a
        # 300 KB series to render one arrow.
        trend_meta = None
        try:
            trends = build_trends(conn, tft_set=tft_set, platform=sd.get("platform"),
                                  puuid_filter=filters.get("puuid_filter"))
            trends["slice_id"] = sd["id"]
            trends["slice_label"] = sd["label"]
            stats["place_change"] = trends["change"]
            stats["trend_window"] = trends.get("window_days")
            if trends["days"]:
                trend_meta = _write(out / f"trends-{sd['id']}.json", trends)
                log.info("  trends for %s: %d days, %.1f KB gzipped",
                         sd["id"], len(trends["days"]), trend_meta["gzip_bytes"] / 1024)
        except Exception:
            log.exception("trend build failed for %s; publishing without place change", sd["id"])
            stats["place_change"] = {}

        meta = _write(out / f"{sd['id']}.json", stats)
        manifest["slices"].append({
            "id": sd["id"], "label": sd["label"],
            "sample_size": stats["sample_size"],
            "last_match_at": stats["last_match_at"],
            "comps": len(stats["comps"]),
            # Route shared guides and suggest real alternatives without fetching
            # every regional sample or mixing them into the active rankings.
            "guide_keys": sorted(stats["comps"]),
            "augments": len(stats["augments"]),
            "pairs": len(stats["augment_comp_pairs"]),
            "url": f"/data/{sd['id']}.json",
            "trends_url": f"/data/trends-{sd['id']}.json" if trend_meta else None,
            "trend_days": len(trends["days"]) if trend_meta else 0,
            **meta,
        })
        log.info("published %s: %d participants, %.1f KB gzipped",
                 sd["id"], stats["sample_size"], meta["gzip_bytes"] / 1024)

    if not manifest["slices"]:
        shutil.rmtree(out)
        raise RuntimeError("nothing published -- is the match store empty?")

    manifest["default_slice"] = manifest["slices"][0]["id"]
    # A local API server has the prior build here. Ephemeral Pages runners
    # instead carry the last committed archive forward during stage-data.
    archive = previous_guides(CURRENT, manifest)
    if archive:
        _write(out / ARCHIVE, archive)
        manifest["previous_patch"] = archive["patch"]
    _write(out / "manifest.json", manifest)

    # Item tooltip content (description, stats, crafting recipe). This is set
    # reference data, not match-derived, so it's the same across every slice
    # and gets written once rather than duplicated per slice.
    if resolver:
        try:
            from static_data import build_item_meta
            item_meta = build_item_meta(resolver)
            meta = _write(out / "item-meta.json", item_meta)
            log.info("published item-meta: %d items, %.1f KB gzipped",
                     len(item_meta), meta["gzip_bytes"] / 1024)
        except Exception:
            log.exception("item metadata build failed; item tooltips will be icon-only")

        # Champion and augment catalogues (cost, role, traits, rarity, ability
        # text). Also set reference data -- same treatment as item-meta above.
        #
        # These are full catalogues, not just what the crawl observed: a stats
        # slice only holds entries that cleared the sample floor, so a client
        # driven purely by stats would show a fraction of the real roster and
        # augment pool. The client joins measured stats onto these.
        try:
            meta = _write(out / "champion-meta.json", champion_meta)
            log.info("published champion-meta: %d champions, %.1f KB gzipped",
                     len(champion_meta), meta["gzip_bytes"] / 1024)
        except Exception:
            log.exception("champion metadata build failed; the Champions tab will degrade to stats-only")

        try:
            from static_data import build_augment_meta
            augment_meta = build_augment_meta(resolver, tft_set)
            meta = _write(out / "augment-meta.json", augment_meta)
            log.info("published augment-meta: %d augments, %.1f KB gzipped",
                     len(augment_meta), meta["gzip_bytes"] / 1024)
        except Exception:
            log.exception("augment metadata build failed; the Augments tab will degrade to stats-only")

        try:
            from static_data import build_trait_meta
            trait_meta = build_trait_meta(resolver, tft_set)
            meta = _write(out / "trait-meta.json", trait_meta)
            log.info("published trait-meta: %d trait keys, %.1f KB gzipped",
                     len(trait_meta), meta["gzip_bytes"] / 1024)
        except Exception:
            log.exception("trait metadata build failed; trait badges will render without icons")

    # Atomic swap: build fully, then flip the pointer.
    tmp = PUBLIC_DIR / f".current.{stamp}"
    if tmp.exists() or tmp.is_symlink():
        tmp.unlink()
    tmp.symlink_to(out.resolve(), target_is_directory=True)
    os.replace(tmp, CURRENT)
    log.info("current -> %s", out)

    builds = sorted(BUILD_DIR.iterdir(), reverse=True)
    for old in builds[keep_builds:]:
        shutil.rmtree(old, ignore_errors=True)
        log.info("pruned old build %s", old.name)

    return out


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default="tft.db")
    ap.add_argument("--set", type=int, dest="tft_set")
    ap.add_argument("--comp-names", help="JSON file mapping signature -> display name")
    ap.add_argument("--patch", help="override the auto-detected patch, e.g. 16.16")
    ap.add_argument("--asset-version", help="Data Dragon version for a historical snapshot")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s: %(message)s")
    names = json.loads(Path(args.comp_names).read_text()) if args.comp_names else None
    publish(args.db, args.tft_set, names, patch=args.patch, asset_version=args.asset_version)
