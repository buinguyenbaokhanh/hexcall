"""Coach from the final boards in a player's own match history.

Three scopes stay separate: the player's results, same-lobby comparisons,
and published ranked observations for the same set and patch. The match
record has no action timeline. Suggestions are experiments for the next
game, never conclusions about choices, offers, or causes of a loss.
"""

from __future__ import annotations

import json
import logging
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from aggregate import MIN_SAMPLES_PAIR, comp_signature, is_legend_augment
from static_data import prettify_id

log = logging.getLogger("review")

# Thresholds. These are judgement calls, not physics -- tune them once you've
# looked at your own data. Each is stated in the output so the user can argue.
GOLD_HOARD_THRESHOLD = 25       # gold left at elimination
LEVEL_BEHIND_THRESHOLD = 0.4    # levels behind lobby peers at same round
FORCE_RATE_THRESHOLD = 0.45     # share of games in one comp
MIN_GAMES_FOR_COMP_VERDICT = 4
MIN_GAMES = 10                  # below this, say so rather than guess


RANKED_QUEUE = 1100

# Queue ids seen in the wild. Riot publishes no queue catalogue through the TFT
# API, and new limited-time modes appear with ids nothing documents -- one real
# account's history held 6100 and 6120, which match no published list. So this
# is a display-name table only, and anything missing falls back to the
# `tft_game_type` the match itself carries rather than rendering as a bare
# number.
QUEUE_NAMES = {
    1090: "Normal",
    1100: "Ranked",
    1110: "Tutorial",
    1130: "Hyper Roll",
    1150: "Double Up",
    1160: "Double Up",
    1210: "Choncc's Treasure",
    1220: "Tacticians Trials",
}

GAME_TYPE_NAMES = {
    "standard": "Standard", "pairs": "Double Up",
    "turbo": "Hyper Roll", "pve": "PvE", "tutorial": "Tutorial",
}

# Queues the published statistics can be compared against.
#
# aggregate.py builds every slice from queue 1100 only, so "vs. the field" is a
# ranked claim and nothing else. Leaks that compare you against your OWN lobby
# -- level, board value, upgrades -- stay valid in any 8-player standard queue,
# because the comparison population is in the match. Double Up is excluded from
# both: it is played in pairs, so a "lobby peer" is not an opponent playing the
# same game you are.
FIELD_COMPARABLE = {RANKED_QUEUE}


def _solo(queue, game_type):
    # Older matches can lack the game type. Only infer it for known solo
    # queues. An unknown queue cannot silently contribute ranked history.
    if queue in {1110, 1130, 1150, 1160, 1220}:
        return False
    return game_type == "standard" or (game_type is None and queue in {1090, RANKED_QUEUE})


def _patch(info):
    # Mirror publish.assign_calendar_patches, including ambiguous rollouts.
    match = re.search(r"\d+\.\d+", info.get("game_version") or "")
    if match:
        return match.group(), "client"
    from publish import calendar_patch
    patch = calendar_patch(info.get("game_datetime"))
    if patch and patch.partition(".")[0] == str(info.get("tft_set_number")):
        return patch, "calendar"
    return None, None


def _field_game(game, stats):
    return bool(game["queue_id"] in FIELD_COMPARABLE and game["lobby_comparable"]
                and game["tft_set"] and str(game["tft_set"]) == str(stats.get("tft_set"))
                and game["patch"] and game["patch"] == (stats.get("patch_build") or stats.get("patch")))


def queue_label(queue_id, game_type=None) -> str:
    """Display name for a queue, falling back to its game type."""
    if queue_id == -1:
        return "Unknown Queue"
    if queue_id in QUEUE_NAMES:
        return QUEUE_NAMES[queue_id]
    if game_type in GAME_TYPE_NAMES:
        return f"{GAME_TYPE_NAMES[game_type]} ({queue_id})"
    return f"Queue {queue_id}"

# How many recent matches to look through to find `count` ranked ones.
#
# match-v1 can't filter by queue, so the only way to know a match is ranked is
# to fetch it. Asking for exactly `count` ids and discarding the rest is what
# this used to do, and for anyone who mixes queues it silently produced a tiny
# sample -- a real account here returned 2 ranked games out of 20 fetched,
# because only 27% of its recent matches were ranked (the rest Double Up,
# Choncc's Treasure, normals). Over-fetching and stopping early costs nothing
# for a ranked-only player and rescues the feature for everyone else.
DEFAULT_LOOKBACK = 100


def fetch_history(client, platform: str, game_name: str, tag_line: str,
                  count: int = 20, lookback: int = DEFAULT_LOOKBACK,
                  queue: int | None = RANKED_QUEUE) -> tuple[str, list[dict]]:
    """Resolve a Riot ID and pull their recent matches.

    Returns EVERY match fetched, not just the target queue. match-v1 can't
    filter by queue, so a match's queue is only knowable by fetching it -- which
    means the other queues have already been paid for by the time they're
    identified, and discarding them would throw away the whole queue breakdown
    for nothing. `queue` only decides when to stop early.

    The region is derived here rather than passed in: account-v1 and match-v1
    use different cluster sets, and every caller that passed one region for both
    silently broke SEA lookups. `platform` is the only thing a caller actually
    knows, so it's the only thing this asks for.
    """
    from riot_client import account_region
    region = account_region(platform)
    acct = client.account_by_riot_id(region, game_name, tag_line)
    if not acct:
        raise RuntimeError(f"No account found for {game_name}#{tag_line} in {region}")
    puuid = acct["puuid"]

    ids = client.match_ids(platform, puuid, count=max(count, lookback)) or []
    matches, hits, examined = [], 0, 0
    for mid in ids:
        m = client.match(platform, mid)
        if not m:
            continue
        examined += 1
        matches.append(m)
        q = m.get("info", {}).get("queue_id")
        if queue is None or q == queue:
            hits += 1
            if hits >= count:
                break
    log.info("%d matches examined, %d in the target queue", examined, hits)
    return puuid, matches


# Cross-set name and art resolution, built once and reused.
#
# The published slice only names the CURRENT set, because that is all a tier
# list needs. A player's history is not so tidy: twenty ranked games reach back
# months, and a Set 15 unit resolves to nothing, so its name falls through to
# the raw id and the portrait falls back to the id's first letter -- rendering
# a whole board as "T" for TFT15_*. On a real account 168 of 437 units came
# back that way.
#
# NameResolver already handles this: champion_portrait() drops to the plain LoL
# champion square for ids Data Dragon has no TFT art for, which is the same
# character and always available. It was simply unreachable from here.
_RESOLVER: object | None = None
_RESOLVER_TRIED = False


def _resolver():
    """The shared NameResolver, or None if Data Dragon is unreachable.

    Built on first use rather than at import: the server should start without
    the network, and a review degrades to prettified ids rather than failing.
    """
    global _RESOLVER, _RESOLVER_TRIED
    if not _RESOLVER_TRIED:
        _RESOLVER_TRIED = True
        try:
            from static_data import load_all, NameResolver
            _RESOLVER = NameResolver(load_all())
        except Exception as e:  # noqa: BLE001
            log.warning("Data Dragon unavailable (%s); older-set units will show "
                        "prettified ids without art", e)
            _RESOLVER = None
    return _RESOLVER


def champion_name(cid: str, stats: dict) -> str:
    """Display name for a champion id from any set."""
    named = (stats.get("champion_names") or {}).get(cid)
    if named:
        return named
    r = _resolver()
    if r:
        try:
            return r.champion(cid)
        except Exception:  # noqa: BLE001
            pass
    return prettify_id(cid)


def champion_icon(cid: str, stats: dict) -> str | None:
    """Portrait for a champion id from any set, or None if there is genuinely
    no art -- summons and minions have none in any source."""
    icon = (stats.get("champion_icons") or {}).get(cid)
    if icon:
        return icon
    r = _resolver()
    if r:
        try:
            return r.champion_portrait(cid)
        except Exception:  # noqa: BLE001
            pass
    return None


def trait_display(tid: str, stats: dict) -> tuple[str, str | None]:
    """(name, icon) for a trait id from any set.

    Same shape of problem as champions: the client's trait catalogue covers the
    published set only, so a Set 15 trait rendered as a grey hex with a number
    and no icon. Data Dragon's tft-trait.json spans sets, so the resolver has
    both -- it was only ever a question of asking it.
    """
    name = (stats.get("trait_names") or {}).get(tid)
    r = _resolver()
    if r:
        try:
            return (name or r.trait(tid)), r.icon_url("traits", tid)
        except Exception:  # noqa: BLE001
            pass
    return (name or prettify_id(tid)), None


def comp_label(sig: str, stats: dict) -> str:
    """A readable name for a comp signature.

    stats["comp_names"] only covers comps that cleared the publish sample
    floor, and a player's own games routinely land outside it -- an off-meta
    board is exactly the kind a tier list won't have. Falling through to the
    raw signature put "TFT17_ShieldTank :: TFT17_AurelionSol" in front of the
    user, so unnamed comps get assembled from the same trait and carry the
    signature already carries.
    """
    if sig == "NoTraits":
        return "Unidentified Board"
    named = (stats.get("comp_names") or {}).get(sig)
    if named:
        return named
    traits, _, carry = sig.partition(" :: ")
    trait_names = stats.get("trait_names") or {}
    champion_names = stats.get("champion_names") or {}
    # Trait ids contain underscores, so keep the full id intact.
    label = "" if traits == "NoTraits" else trait_names.get(traits) or prettify_id(traits)
    if carry:
        label = f"{label} {champion_names.get(carry) or prettify_id(carry)}".strip()
    return label or sig


def _me(match: dict, puuid: str) -> dict | None:
    for p in match.get("info", {}).get("participants", []):
        if p.get("puuid") == puuid:
            return p
    return None


# --- individual leak detectors -------------------------------------------

def leak_augment_fit(games: list[dict], stats: dict) -> dict | None:
    """Describe the observed association for each supported pairing."""
    pair = {(p["augment"], p["comp"]): p for p in stats.get("augment_comp_pairs", [])
            if p.get("n", 0) >= MIN_SAMPLES_PAIR}
    rows, lifts = [], []

    for g in games:
        sig = g["sig"]
        per_aug = []
        for a in g["augments"]:
            rec = pair.get((a, sig))
            if rec:
                per_aug.append({
                    "augment": a,
                    "name": stats.get("augment_names", {}).get(a, a),
                    "lift": rec["lift_vs_comp"],
                    "n": rec["n"],
                })
        if not per_aug:
            continue
        lifts.append(statistics.mean(x["lift"] for x in per_aug))
        worst = max(per_aug, key=lambda x: x["lift"])
        if worst["lift"] > 0.25:
            rows.append({"comp": comp_label(sig, stats), "augment": worst["name"],
                         "lift": round(worst["lift"], 2), "placement": g["placement"],
                         "boards": worst["n"]})
    if len(lifts) < 3:
        return None
    avg = statistics.mean(lifts)
    return {
        "id": "augment_fit", "title": "Augment Pairings",
        "severity": "medium" if avg > 0.25 and len(rows) >= 2 else "ok",
        "metric": f"{avg:+.2f} places across {len(lifts)} comparable games",
        "detail": "Each game averages its recorded augment pairings against the comp average. "
                  "A positive difference means those pairings placed lower.",
        "examples": sorted(rows, key=lambda r: -r["lift"])[:4],
        "caveat": "The record omits the alternatives you were offered. The gap cannot isolate an augment’s effect.",
    }


def _loss_golds(games):
    return [g for g in games if g["placement"] >= 5 and g["gold_left"] is not None]


def leak_gold_hoarding(games: list[dict]) -> dict | None:
    losses = _loss_golds(games)
    if len(losses) < 3:
        return None
    bad = [g for g in losses if g["gold_left"] >= GOLD_HOARD_THRESHOLD]
    repeated = len(bad) >= 2
    return {
        "id": "gold_hoarding",
        "title": "Gold Left at Elimination",
        "severity": "high" if len(bad) >= 3 and len(bad)*2 >= len(losses) else "medium" if repeated else "ok",
        "metric": f"{len(bad)} of {len(losses)} bottom-four finishes with {GOLD_HOARD_THRESHOLD}+ gold",
        "detail": f"Across bottom-four finishes with recorded gold, you averaged "
                  f"{statistics.mean(g['gold_left'] for g in losses):.1f} gold left.",
        "examples": [{"placement": g["placement"], "gold": g["gold_left"],
                      "round": g["last_round"]} for g in bad[:4]],
        "caveat": "A final balance cannot tell us when the gold arrived or which upgrades were available.",
    }


def leak_level_tempo(games: list[dict]) -> dict | None:
    diffs = []
    for g in games:
        peers = [p["level"] for p in _peers(g) if p.get("level")]
        if g["level"] and len(peers) >= MIN_PEERS:
            diffs.append(g["level"] - statistics.mean(peers))
    if len(diffs) < MIN_GAMES // 2:
        return None
    avg = statistics.mean(diffs)
    return {
        "id": "level_tempo",
        "title": "Final Level",
        "severity": "medium" if avg < -LEVEL_BEHIND_THRESHOLD else "ok",
        "metric": f"{avg:+.2f} levels over {len(diffs)} games",
        "detail": "Compared with players who finished within one round of you. Reroll builds may finish "
                  "at lower levels by design. The record has no XP purchase times.",
    }


def leak_comp_flexibility(games: list[dict], stats: dict) -> dict | None:
    games = [g for g in games if " :: " in g["sig"] and not g["sig"].startswith("NoTraits")]
    if len(games) < MIN_GAMES:
        return None
    counts = Counter(g["sig"] for g in games)
    top_sig, top_n = counts.most_common(1)[0]
    rate = top_n / len(games)
    bottom = sum(g["sig"] == top_sig and g["placement"] >= 5 for g in games)
    # Shannon entropy normalised by the max for this many games.
    total = sum(counts.values())
    ent = -sum((c / total) * math.log2(c / total) for c in counts.values())
    max_ent = math.log2(len(counts)) if len(counts) > 1 else 1
    return {
        "id": "comp_flexibility",
        "title": "Comp Flexibility",
        "severity": "medium" if rate > FORCE_RATE_THRESHOLD and bottom * 2 > top_n else "ok",
        "metric": f"{comp_label(top_sig, stats)} in {top_n} of {len(games)} games",
        "detail": f"You placed bottom four in {bottom} of {top_n} games with {comp_label(top_sig, stats)}. "
                  "The final board cannot show which other lines you considered.",
        "diversity_score": round(ent / max_ent, 2) if max_ent else 0,
    }


def leak_comp_skill_gap(games: list[dict], stats: dict) -> dict | None:
    """Which comps do you underperform the field in?"""
    by_comp: dict[str, list[int]] = defaultdict(list)
    for g in games:
        by_comp[g["sig"]].append(g["placement"])

    rows = []
    for sig, places in by_comp.items():
        field = stats["comps"].get(sig)
        if not field or len(places) < MIN_GAMES_FOR_COMP_VERDICT:
            continue
        mine = statistics.mean(places)
        rows.append({
            "comp": comp_label(sig, stats),
            "games": len(places),
            "your_avg": round(mine, 2),
            "field_avg": field["avg_placement"],
            "field_n": field.get("n"),
            "gap": round(mine - field["avg_placement"], 2),
        })
    if not rows:
        return None
    rows.sort(key=lambda r: -r["gap"])
    worst = rows[0]
    return {
        "id": "comp_skill_gap",
        "title": "Results by Comp",
        "severity": "high" if worst["games"] >= 8 and worst["gap"] > 0.7 else "medium" if worst["gap"] > 0.3 else "ok",
        "metric": f"{worst['comp']} · {worst['gap']:+.2f} places in {worst['games']} games",
        "detail": f"You averaged {worst['your_avg']:.2f} on {worst['comp']}. The selected sample averaged "
                  f"{worst['field_avg']:.2f}" + (f" across {worst['field_n']:,} boards." if worst['field_n'] else "."),
        "caveat": "Lower is better. Small personal samples can change quickly.",
        "table": rows,
    }


def leak_exit_timing(games: list[dict]) -> dict | None:
    rounds = [g["last_round"] for g in games if g["placement"] >= 5 and g["last_round"]]
    if len(rounds) < 3:
        return None
    early = sum(r <= 26 for r in rounds)
    return {
        "id": "exit_timing",
        "title": "Early Exits",
        "severity": "medium" if early > len(rounds)/2 else "ok",
        "metric": f"{early} of {len(rounds)} bottom-four finishes by round 26",
        "detail": f"Your average final round in these games was {statistics.mean(rounds):.1f}. "
                  "The final round shows when a game ended. HP and combat history are unavailable.",
    }


# --- board reconstruction -------------------------------------------------
#
# match-v1 encodes cost as `rarity` on a non-obvious scale -- 0,1,2,4,6 rather
# than 0..4 -- and star level as `tier`. Verified against the store: rarity 0
# is Aatrox/Lissandra (1-cost), 6 is Shen/Bard (5-cost). 9 is the summon and
# PVE pseudo-unit class, which has no shop cost and is excluded rather than
# guessed at.
RARITY_COST = {0: 1, 1: 2, 2: 3, 4: 4, 6: 5}
# A star level costs three copies of the one below it, which is what makes
# board value roughly linear in gold rather than in unit count.
STAR_MULT = {1: 1, 2: 3, 3: 9, 4: 27}
ITEM_WEIGHT = 3.0  # heuristic score per equipped item entry

# How far apart two boards' exit rounds can be and still be compared. Board
# value climbs with every round survived, so comparing a stage-4 death against
# a stage-6 one measures when you died, not how well you built.
PEER_ROUND_WINDOW = 1

# Peers needed before a game contributes to a lobby comparison. Two is the same
# floor leak_level_tempo uses; three discards roughly half the games, because a
# typical lobby only has two or three boards going out within a round of each
# other.
MIN_PEERS = 2


def board_value(p: dict) -> float:
    """A shop-cost proxy with a fixed weight per equipped item entry."""

    total = 0.0
    for u in p.get("units", []):
        cost = RARITY_COST.get(u.get("rarity"))
        if cost is None:          # summons and PVE units aren't bought
            continue
        total += cost * STAR_MULT.get(u.get("tier"), 1)
        total += ITEM_WEIGHT * len(u.get("itemNames") or [])
    return total


def _peers(g: dict) -> list[dict]:
    """Lobby boards that ended within PEER_ROUND_WINDOW of yours."""
    if not g["last_round"]:
        return []
    return [p for p in g["lobby"]
            if p.get("puuid") != g["puuid"] and p.get("last_round")
            and abs(p["last_round"] - g["last_round"]) <= PEER_ROUND_WINDOW]


def _upgrade_count(player):
    return sum((u.get("tier") or 1) >= 2 for u in player.get("units", [])
               if u.get("rarity") in RARITY_COST)


def _board_diffs(games, measure):
    diffs = []
    for game in games:
        mine = measure(game["participant"])
        peers = [measure(p) for p in _peers(game) if board_value(p)]
        if board_value(game["participant"]) and len(peers) >= MIN_PEERS:
            diffs.append(mine - statistics.mean(peers))
    return diffs


def leak_board_strength(games: list[dict]) -> dict | None:
    diffs = _board_diffs(games, board_value)
    if len(diffs) < MIN_GAMES // 2:
        return None
    avg = statistics.mean(diffs)
    return {
        "id": "board_strength", "title": "Board Value Estimate",
        "severity": "ok",
        "metric": f"{avg:+.1f} vs. peers across {len(diffs)} games",
        "detail": "The estimate adds shop costs for upgraded units and three points per equipped item. "
                  "Peers finished within one round of you.",
        "caveat": "This estimate cannot measure combat strength, positioning or money spent rolling.",
    }


def _build_comparison(g, stats):
    """Compare equal item counts on the same estimated carry.

    Prefer a widely observed set sharing items with the player. Selecting
    the lowest placement across every set would favour tiny outliers.
    """
    carry = g["sig"].partition(" :: ")[2]
    mine = max((u for u in g["participant"].get("units", []) if u.get("character_id") == carry),
               key=lambda u: len(u.get("itemNames") or []), default=None)
    held = sorted(mine.get("itemNames") or []) if mine else []
    if len(held) < 2 or any(i.startswith("DA_Component_") for i in held):
        return None
    builds = [b for b in stats.get("unit_items", {}).get(carry, [])
              if len(b["items"]) == len(held) and b.get("n", 0) >= MIN_SAMPLES_PAIR
              and not any(i.startswith("DA_Component_") for i in b["items"])]
    if not builds:
        return None
    match = next((b for b in builds if sorted(b["items"]) == held), None)
    # One swap at a time where possible. Keep duplicate copies distinct.
    held_counts = Counter(held)
    nearby = [b for b in builds if sum((Counter(b["items"]) - held_counts).values()) <= 1]
    best = max(nearby or builds, key=lambda b: b["n"])
    gap = match["avg_placement"] - best["avg_placement"] if match else None
    names = stats.get("item_names", {})
    return {
        "carry": champion_name(carry, stats),
        "yours": [names.get(i) or prettify_id(i) for i in held],
        "yours_icons": [stats.get("item_icons", {}).get(i) for i in held],
        "your_place": match["avg_placement"] if match else None,
        "your_n": match["n"] if match else None,
        "best": best.get("names") or [names.get(i) or prettify_id(i) for i in best["items"]],
        "best_icons": best.get("icons") or [stats.get("item_icons", {}).get(i) for i in best["items"]],
        "best_n": best["n"],
        "gap": round(gap, 2) if gap is not None else None,
        "best_place": best["avg_placement"], "placement": g["placement"],
    }


def leak_itemisation(games: list[dict], stats: dict) -> dict | None:
    rows = [row for g in games if (row := _build_comparison(g, stats))]
    if not rows:
        return None
    gaps = [r["gap"] for r in rows if r["gap"] is not None]
    rows.sort(key=lambda r: r["gap"] if r["gap"] is not None else -9, reverse=True)
    # Weight the average by games, but show the same suggestion only once.
    examples = {}
    for row in rows:
        if sorted(row["best"]) != sorted(row["yours"]):
            examples.setdefault((row["carry"], tuple(row["yours"])), row)
    avg = statistics.mean(gaps) if gaps else None
    return {
        "id": "itemisation", "title": "Carry Items",
        "severity": "medium" if len(gaps) >= 3 and avg > 0.25 and sum(x > .25 for x in gaps) >= 2 else "ok",
        "metric": (f"{avg:+.2f} places over {len(gaps)} " + ("game" if len(gaps) == 1 else "games"))
                  if gaps else "No exact build sample",
        "detail": f"Exact item matches in the ranked sample · {len(gaps)} of {len(rows)}. "
                  "Each reference uses the same number of items on the estimated carry. "
                  "The comparison favours common builds within one swap when available.",
        "builds": list(examples.values())[:5],
        "caveat": "The gap compares ranked build averages across comps. It cannot predict your result. "
                  "Component drops and build order are unknown.",
    }


def leak_star_tempo(games: list[dict]) -> dict | None:
    diffs = _board_diffs(games, _upgrade_count)
    if len(diffs) < MIN_GAMES // 2:
        return None
    avg = statistics.mean(diffs)
    return {
        "id": "star_tempo", "title": "Upgraded Units",
        "severity": "high" if avg < -1.2 else "medium" if avg < -0.5 else "ok",
        "metric": f"{avg:+.1f} upgraded units across {len(diffs)} games",
        "detail": "This compares two-star or higher units with players who finished within one round "
                  "of you. Level and reroll strategy can both affect that count.",
    }


def _components(game):
    return [item for unit in game["participant"].get("units", [])
            for item in unit.get("itemNames") or [] if item.startswith("DA_Component_")]


def leak_empty_slots(games: list[dict]) -> dict | None:
    # The API cannot tell us how many items were available. An empty slot
    # is not evidence of a missed craft. Only count explicit components.
    observed = [g for g in games if g["placement"] >= 5 and g["participant"].get("units")]
    loose = [g for g in observed if len(_components(g)) >= 2]
    if not loose:
        return None
    return {
        "id": "empty_slots", "title": "Equipped Components",
        "severity": "medium" if len(loose) >= 2 and len(observed) >= 3 else "ok",
        "metric": f"{len(loose)} of {len(observed)} bottom-four finishes with 2+ components",
        "detail": "These boards had multiple single components equipped on units. "
                  "They may have been on separate holders. Bench inventory is unavailable.",
    }


def _rivals(g):
    if " :: " not in g["sig"] or g["sig"].startswith("NoTraits"):
        return 0
    return sum(p.get("puuid") != g["puuid"] and comp_signature(p) == g["sig"] for p in g["lobby"])


def leak_contested(games: list[dict], stats: dict) -> dict | None:
    contested, free = [], []
    for g in games:
        if " :: " not in g["sig"] or g["sig"].startswith("NoTraits"):
            continue
        (contested if _rivals(g) else free).append(g["placement"])
    if len(contested) < 3 or len(free) < 3:
        return None
    gap = statistics.mean(contested) - statistics.mean(free)
    return {
        "id": "contested", "title": "Shared Comps",
        "severity": "high" if gap > 1 and len(contested) >= 5 else "medium" if gap > 0.5 else "ok",
        "metric": f"{gap:+.2f} places when another board shared your comp",
        "detail": f"You averaged {statistics.mean(contested):.2f} in {len(contested)} games with a shared "
                  f"comp and {statistics.mean(free):.2f} in {len(free)} without one.",
        "caveat": "Matching uses the main trait and estimated carry on final boards. "
                  "Early competition and later switches are invisible.",
    }


# --- playstyle profile ----------------------------------------------------


def _unit_overlaps(games):
    overlaps = []
    for a, b in zip(games, games[1:]):
        if a["tft_set"] != b["tft_set"]:
            continue
        ua = {u["character_id"] for u in a["participant"].get("units", []) if u.get("character_id")}
        ub = {u["character_id"] for u in b["participant"].get("units", []) if u.get("character_id")}
        if ua and ub:
            overlaps.append(len(ua & ub) / len(ua | ub))
    return overlaps


def player_tags(games: list[dict], stats: dict) -> list[dict]:
    """Descriptive tags require multiple completed games."""

    tags = []
    n = len(games)

    # Unit overlap between consecutive games: are you rebuilding each game or
    # replaying one?
    overlaps = _unit_overlaps(games)
    if len(overlaps) >= 3:
        ov = statistics.mean(overlaps)
        tags.append({
            "id": "flexibility",
            "label": "Flexible" if ov < 0.30 else "Specialist" if ov > 0.5 else "Balanced",
            "tone": "good" if ov < 0.30 else "neutral",
            "detail": f"Your units overlapped by {ov*100:.0f}% on average between consecutive games in the same set",
            "criteria": "Flexible under 30% overlap, Specialist over 50%",
        })

    elims = [g["participant"]["players_eliminated"] for g in games
             if g["participant"].get("players_eliminated") is not None]
    if len(elims) >= 3:
        e = statistics.mean(elims)
        tags.append({
            "id": "aggression",
            "label": "Few Eliminations" if e < 0.8 else "Frequent Eliminations" if e > 1.4 else "Balanced",
            "tone": "neutral",
            "detail": f"You eliminate {e:.1f} players per game",
            "criteria": "Few Eliminations under 0.8, Frequent Eliminations over 1.4",
        })

    places = [g["placement"] for g in games]
    spread = max(places) - min(places)
    tags.append({
        "id": "variance",
        "label": "Close Finishes" if spread <= 2 else "Placement Range",
        "tone": "neutral",
        "detail": f"Best finish #{min(places)} · Lowest finish #{max(places)} across {n} games",
        "criteria": "Close finishes span at most two places from best to worst",
    })

    golds = [g["gold_left"] for g in _loss_golds(games)]
    if len(golds) >= 3:
        gl = statistics.mean(golds)
        tags.append({
            "id": "economy",
            "label": "Spends Down" if gl < 12 else "High Reserve" if gl > 25 else "Balanced",
            "tone": "good" if gl < 12 else "bad" if gl > 25 else "neutral",
            "detail": f"You averaged {gl:.0f} gold left in {len(golds)} bottom-four finishes",
            "criteria": "Spends Down under 12 gold, High Reserve over 25",
        })

    # The trait you actually main, by units fielded rather than by comps played
    # -- a trait you splash three of in every game is more your identity than
    # one headline trait you hit twice.
    trait_units = Counter()
    for g in games:
        for t in g["participant"].get("traits", []):
            if t.get("tier_current", 0) > 0:
                trait_units[t["name"]] += t.get("num_units", 0)
    if trait_units:
        top, units = trait_units.most_common(1)[0]
        trait = stats.get("trait_names", {}).get(top) or prettify_id(top)
        tags.append({
            "id": "main_trait",
            "label": trait,
            "tone": "accent",
            "detail": f"You field {units/n:.1f} {trait} units per game",
            "criteria": "Most-played trait by unit count across all games",
        })

    return tags


def playstyle_axes(games: list[dict]) -> list[dict]:
    """Two measured axes. Deliberately not the four a client-side overlay can
    show -- damage type and board role need per-unit combat data that match-v1
    doesn't return, and inventing them from unit names would be a guess."""
    axes = []

    overlaps = _unit_overlaps(games)
    if len(overlaps) >= 3:
        axes.append({"id": "flex", "left": "Flexible", "right": "Specialist",
                     "value": round(min(max(statistics.mean(overlaps) / 0.7, 0), 1), 3)})

    golds = [g["gold_left"] for g in _loss_golds(games)]
    if len(golds) >= 3:
        axes.append({"id": "econ", "left": "Spends Down", "right": "Saves",
                     "value": round(min(max(statistics.mean(golds) / 45, 0), 1), 3)})

    return axes


# --- advice ---------------------------------------------------------------

# Each exercise has an observable check. The order breaks ties between
# equally severe patterns, prioritising more directly observed decisions.
FIXES = {
    "gold_hoarding": (
        "Before a fight that could knock you out, identify one upgrade you can field immediately. "
        "Spend only if it improves the board.",
        "Track how often you finish bottom four with 25+ gold over your next five games.",
    ),
    "empty_slots": (
        "Before splitting components between units, check whether the pair makes an item "
        "your carry or frontline can use.",
        "At your next elimination, count the loose components still equipped.",
    ),
    "contested": (
        "Scout for other players holding your carry before spending on rerolls. Pick a second "
        "carry that can use the same items.",
        "Write down one alternative before you roll and whether you needed it.",
    ),
    "star_tempo": (
        "Before buying XP, compare your closest two-star upgrade with what another slot would add.",
        "Count upgraded units on your final board and compare them with opponents exiting nearby.",
    ),
    "itemisation": (
        "Compare your carry’s final items with a common build and plan one alternative craft.",
        "After the next game, check which components would actually have allowed that swap.",
    ),
    "comp_skill_gap": (
        "Compare the final lineup to the comp guide and identify one unit or item to prioritise.",
        "Track that change and your next three finishes on the same comp.",
    ),
    "level_tempo": (
        "Before rerolling, name the unit you would add at the next level. Buy XP if that "
        "addition is worth more than pursuing another upgrade.",
        "Record the level you reached and whether the extra unit made it onto your board.",
    ),
    "exit_timing": (
        "At stage 3-2, check your frontline and strongest available craft before saving for a late carry.",
        "Track which of your next bottom-four games end by round 26.",
    ),
    "augment_fit": (
        "Compare the next augment’s effect with your current units and one alternative lineup.",
        "Check how many units on the final board benefited from the effect.",
    ),
    "comp_flexibility": (
        "Try naming a second comp that shares an early item before committing to your usual carry.",
        "After the game, note which units made the first or second option easier to play.",
    ),
}


def _exercise(key, title, evidence, action=None):
    default, check = FIXES[key]
    return {"title": title, "evidence": evidence, "do": action or default, "check": check}


def improvement_plan(leaks: list[dict], tag_labels: dict[str, str]) -> list[dict]:
    """Choose up to three distinct experiments from supported observations."""
    plan = []
    for leak in leaks:
        key = leak["id"]
        if leak["severity"] == "ok" or key not in FIXES:
            continue
        action = None
        if key == "itemisation" and leak["builds"]:
            row = leak["builds"][0]
            action = (f"On {row['carry']}, compare your items with {', '.join(row['best'])} "
                      f"({row['best_n']:,} ranked observations). Check which swap your drops allow.")
        elif key == "comp_skill_gap":
            comp = leak["table"][0]["comp"]
            action = f"Open {comp} in Team Comps and compare your carry’s items with the recorded holders."
        elif key == "contested" and tag_labels.get("flexibility") == "Specialist":
            action = ("Your recent boards share many units. Pick a second carry for your usual items "
                      "and scout for rivals before rerolling.")
        evidence = leak["detail"] if key in ("contested", "comp_skill_gap", "comp_flexibility") else leak["metric"]
        if key == "itemisation":
            evidence = f"Your item sets vs. the ranked examples averaged {leak['metric']}. Lower is better."
        plan.append({**_exercise(key, leak["title"], evidence, action),
                     "leak": key, "severity": leak["severity"], "metric": leak["metric"],
                     "tailored": bool(action)})
        if len(plan) == 3:
            break
    return plan


def _game_coaching(game, stats):
    """One testable idea even when there are too few games for a pattern."""
    if not game["lobby_comparable"]:
        return None
    if game["placement"] >= 5:
        gold = game["gold_left"]
        if gold is not None and gold >= GOLD_HOARD_THRESHOLD:
            return _exercise("gold_hoarding", "Check Your Spending Window",
                             f"You finished {game['placement']}th with {gold} gold left.")
        components = _components(game)
        if len(components) >= 2:
            return _exercise("empty_slots", "Check Your Component Pairs",
                             f"Your final board had {len(components)} single components equipped.")
        rivals = _rivals(game)
        if rivals:
            return _exercise("contested", "Prepare a Backup Carry",
                             f"Other final boards with your main trait and estimated carry · {rivals}.")
        peers = [p for p in _peers(game) if board_value(p)]
        if len(peers) >= MIN_PEERS and board_value(game["participant"]):
            mine = _upgrade_count(game["participant"])
            avg = statistics.mean(_upgrade_count(p) for p in peers)
            if avg - mine >= 1:
                return _exercise("star_tempo", "Check Your Upgrades",
                                 f"You had {mine} upgraded units. The {len(peers)} boards finishing "
                                 f"within one round of yours averaged {avg:.1f}.")
    if _field_game(game, stats):
        comparison = _build_comparison(game, stats)
        if comparison:
            name = comparison["carry"]
            same = sorted(comparison["yours"]) == sorted(comparison["best"])
            observed = comparison["your_n"]
            evidence = (f"{name} held {', '.join(comparison['yours'])}. "
                        + (f"The selected sample records this set {observed:,} times."
                           if observed else "This exact set has no published sample."))
            action = ("Pick a backup item that uses one of the same components in case your drops change."
                      if same else f"Compare with {', '.join(comparison['best'])} "
                      f"({comparison['best_n']:,} observations) if your components allow it.")
            return _exercise("itemisation", f"Review {name}’s Items", evidence, action)
    lineup = f" with {comp_label(game['sig'], stats)}" if game["sig"] != "NoTraits" else ""
    if game["placement"] <= 4:
        return {"title": "Keep a Repeatable Choice",
                "evidence": f"You reached the top four{lineup}.",
                "do": "Identify one early item or unit you could use again with a different shop.",
                "check": "In the next game, note whether that choice still fit the board you found."}
    return _exercise("exit_timing", "Plan a Board Check",
                     f"You finished {game['placement']}th{lineup}.")


# --- orchestration --------------------------------------------------------


def _split(puuid: str, matches: list[dict]) -> tuple[list[dict], list[dict]]:
    """Flatten raw matches into this player's games, plus the queue breakdown."""
    all_games = []
    seen = set()
    for m in matches:
        me = _me(m, puuid)
        if not me or me.get("placement") not in range(1, 9):
            continue
        mid = m.get("metadata", {}).get("match_id")
        if mid and mid in seen:
            continue
        seen.add(mid)
        info = m.get("info", {})
        q = info.get("queue_id")
        if q is None:
            q = -1
        patch, source = _patch(info)
        all_games.append({
            "match_id": mid,
            "tft_set": info.get("tft_set_number"),
            "patch": patch, "patch_source": source,
            "lobby_comparable": _solo(q, info.get("tft_game_type")),
            "puuid": puuid,
            "placement": me.get("placement"),
            "level": me.get("level") or None,
            "last_round": me.get("last_round"),
            "gold_left": me.get("gold_left"),
            "played_at": info.get("game_datetime"),
            "queue_id": q,
            "queue": queue_label(q, info.get("tft_game_type")),
            "game_type": info.get("tft_game_type"),
            "augments": [a for a in (me.get("augments") or []) if not is_legend_augment(a)],
            "sig": comp_signature(me),
            # The whole participant record, kept so the board diagnostics can
            # read units, items and traits without re-walking the match.
            "participant": me,
            "lobby": info.get("participants", []),
        })

    # Newest first, which is the order Riot returns and the order the tags
    # assume when they compare consecutive games.
    all_games.sort(key=lambda g: g.get("played_at") or 0, reverse=True)

    # Counts cover everything fetched, which is a window rather than the whole
    # account -- labelled as such by the client so "3 Double Up" doesn't read as
    # a lifetime total.
    queues = []
    for qid, n in Counter(g["queue_id"] for g in all_games).most_common():
        rows = [g for g in all_games if g["queue_id"] == qid]
        solo = all(g["lobby_comparable"] for g in rows)
        queues.append({"id": qid, "label": rows[0]["queue"], "games": n,
                       "game_type": rows[0]["game_type"], "lobby_comparable": solo,
                       "field_comparable": solo and qid in FIELD_COMPARABLE})
    for i, g in enumerate(all_games):
        g["recent_index"] = i

    return all_games, queues


def analyse(puuid: str, matches: list[dict], stats: dict,
            queue: int | None = RANKED_QUEUE) -> dict:
    """Summarise and diagnose one player's history for a single queue.

    Kept for the CLI and for callers that want one queue. The web endpoint uses
    analyse_all, which returns every queue from the same fetch.
    """
    all_games, queues = _split(puuid, matches)

    if queue is None:
        # "All queues" cannot mean literally all of them. Placement doesn't
        # carry the same meaning across game types: Tacticians Trials is a
        # one-player PvE mode where placement is always 1, so averaging it in
        # silently improves your record, and Double Up is scored in pairs.
        # Aggregating only `standard` keeps the 1-8 scale meaning one thing,
        # and uses the game type the match reports rather than an id list that
        # would miss every new limited-time mode.
        games = [g for g in all_games if g["lobby_comparable"]]
    else:
        games = [g for g in all_games if g["queue_id"] == queue]

    view = _queue_view(games, stats, queue)
    if view is None:
        label = queue_label(queue) if queue is not None else "any standard"
        return {"error": f"no {label} games found in this account's recent history",
                "queues": queues, "examined": len(all_games)}

    return {
        **view,
        "recent": _recent(all_games, stats),
        "patch": stats.get("patch"),
        "slice_id": stats.get("slice_id"),
        "compared_against": stats.get("slice_label", "published stats"),
        "queues": queues,
        "examined": len(all_games),
    }


def analyse_all(puuid: str, matches: list[dict], stats: dict) -> dict:
    """Every queue's view from a single fetch.

    Tabs re-analysing on click meant a fresh Riot round-trip per tab -- about a
    minute each under a development key's rate limit, for data already sitting
    in memory. The matches are fetched once; slicing them by queue is pure
    arithmetic, so all views are computed together and the client switches
    between them without touching the network.
    """
    all_games, queues = _split(puuid, matches)
    views = {}
    std = [g for g in all_games if g["lobby_comparable"]]
    v = _queue_view(std, stats, None)
    if v:
        views["all"] = v
    for q in {g["queue_id"] for g in all_games}:
        v = _queue_view([g for g in all_games if g["queue_id"] == q], stats, q)
        if v:
            views[str(q)] = v
    return {
        "views": views,
        "recent": _recent(all_games, stats),
        "patch": stats.get("patch"),
        "slice_id": stats.get("slice_id"),
        "compared_against": stats.get("slice_label", "published stats"),
        "queues": queues,
        "examined": len(all_games),
    }


def _queue_view(games: list[dict], stats: dict, queue: int | None) -> dict | None:
    """Summary, leaks, tags and plan for one queue's games."""
    if not games:
        return None

    placements = [g["placement"] for g in games]
    summary = {
        "games": len(games),
        "avg_placement": round(statistics.mean(placements), 2),
        "top4_rate": round(sum(1 for p in placements if p <= 4) / len(placements), 3),
        "win_rate": round(sum(1 for p in placements if p == 1) / len(placements), 3),
        "field_avg": stats["baseline_placement"],
        # Whether that number is a MEASUREMENT or an identity.
        #
        # Every 8-player lobby contributes placements 1..8 exactly once, so the
        # mean over all boards in an unfiltered slice is 4.5 by construction --
        # it cannot come out any other way, and it is identical for global-all
        # and sg2-all despite one having twice the sample. Only slices that
        # filter PARTICIPANTS carry information here: global-apex reads 4.054,
        # because apex players in mixed lobbies genuinely place better.
        #
        # Presented as "field 4.50" it reads like a benchmark the slice was
        # measured against, and invites the conclusion that switching slices
        # would move it. The client labels the two cases differently instead of
        # hiding the number, since 4.5 is still the honest midpoint to sit
        # above or below.
        "field_avg_measured": abs(stats["baseline_placement"] - 4.5) > 0.05,
        "placement_counts": {str(i): placements.count(i) for i in range(1, 9)},
        "low_sample": len(games) < MIN_GAMES,
    }

    # Which comparisons the selected queue actually supports. Running the
    # field-relative detectors on Double Up would compare a paired game against
    # a ranked solo tier list and report the mismatch as the player's mistake.
    # "vs. the field" is a ranked claim and only a ranked claim, so the
    # aggregate view never makes it -- it spans normals and limited-time modes
    # the tier list was not built from. Lobby-relative checks still hold there,
    # because the comparison population is inside each match.
    lobby_ok = all(g["lobby_comparable"] for g in games)
    field_games = [g for g in games if _field_game(g, stats)] if queue in FIELD_COMPARABLE else []
    field_ok = len(field_games) == len(games)
    detectors = []
    if field_games:
        detectors.extend((leak_itemisation(field_games, stats),
                          leak_augment_fit(field_games, stats),
                          leak_comp_skill_gap(field_games, stats)))
    if lobby_ok:
        detectors.extend((leak_board_strength(games), leak_contested(games, stats),
                          leak_star_tempo(games), leak_level_tempo(games),
                          leak_gold_hoarding(games), leak_empty_slots(games),
                          leak_comp_flexibility(games, stats), leak_exit_timing(games)))
    leaks = [d for d in detectors if d]
    priority = list(FIXES) + ["board_strength"]
    order = {"high": 0, "medium": 1, "ok": 2}
    leaks.sort(key=lambda d: (order[d["severity"]], priority.index(d["id"])))

    profile_ok = lobby_ok and len(games) >= MIN_GAMES // 2
    tags = player_tags(games, stats) if profile_ok else []
    names = {t["id"]: t["label"] for t in tags}

    return {
        "summary": summary,
        "leaks": leaks,
        "tags": tags,
        "axes": playstyle_axes(games) if profile_ok else [],
        "plan": improvement_plan(leaks, names),
        "queue": queue,
        "queue_label": games[0]["queue"] if queue is not None else "All 8-Player Queues",
        "field_comparable": field_ok,
        "field_games": len(field_games),
        "recent_indices": [g["recent_index"] for g in games],
        "lobby_comparable": lobby_ok,
    }


def _recent(all_games: list[dict], stats: dict) -> list[dict]:
    """Every fetched game, tagged with its queue so the client can tab locally."""
    return [
        {"placement": g["placement"], "comp": comp_label(g["sig"], stats),
         "queue": g["queue"], "queue_id": g["queue_id"],
         "tft_set": g["tft_set"], "patch": g["patch"], "patch_source": g["patch_source"],
         "lobby_comparable": g["lobby_comparable"], "field_comparable": _field_game(g, stats),
         "comp_sig": g["sig"] if _field_game(g, stats) and g["sig"] in stats["comps"] else None,
         "coaching": _game_coaching(g, stats),
         "level": g["level"], "round": g["last_round"], "gold": g["gold_left"],
         "played_at": g["played_at"],
         "board_value": round(board_value(g["participant"])) or None,
         "eliminations": g["participant"].get("players_eliminated"),
         "damage": g["participant"].get("total_damage_to_players"),
         "augments": [stats.get("augment_names", {}).get(a, a) for a in g["augments"]],
         "traits": [
             # `style` comes straight from the match, which is Riot's own value
             # for the tier the board reached -- more authoritative than
             # re-deriving it from breakpoint tables, and available for sets
             # whose breakpoints the client never loaded.
             dict(zip(("label", "icon"), trait_display(t["name"], stats)),
                  name=t["name"], units=t.get("num_units", 0), style=t.get("style", 0))
             for t in sorted(g["participant"].get("traits", []),
                             key=lambda t: (-t.get("style", 0), -t.get("num_units", 0)))
             if t.get("tier_current", 0) > 0
         ][:6],
         "units": [
             {"id": u.get("character_id"),
              "name": champion_name(u.get("character_id"), stats),
              "icon": champion_icon(u.get("character_id"), stats),
              "cost": RARITY_COST.get(u.get("rarity")),
              "star": u.get("tier"),
              "items": [stats.get("item_names", {}).get(i, i) for i in (u.get("itemNames") or [])],
              "item_icons": [stats.get("item_icons", {}).get(i) for i in (u.get("itemNames") or [])]}
             for u in sorted(g["participant"].get("units", []),
                             key=lambda u: -(RARITY_COST.get(u.get("rarity")) or 0))
             if u.get("character_id") and RARITY_COST.get(u.get("rarity")) is not None
         ],
        }
        for g in all_games
    ]


def main() -> None:
    import argparse
    from riot_client import RiotTFTClient

    ap = argparse.ArgumentParser(description="Review your own recent TFT games.")
    ap.add_argument("riot_id", help="GameName#TAG")
    ap.add_argument("--platform", default="na1")
    ap.add_argument("--count", type=int, default=20)
    ap.add_argument("--stats", default="public/current/global-apex.json")
    ap.add_argument("--out", default="review.json")
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    if "#" not in args.riot_id:
        raise SystemExit("Riot ID must look like GameName#TAG")
    name, tag = args.riot_id.rsplit("#", 1)

    stats = json.loads(Path(args.stats).read_text())
    client = RiotTFTClient()

    log.info("resolving %s#%s ...", name, tag)
    puuid, matches = fetch_history(client, args.platform, name, tag, args.count)
    log.info("pulled %d ranked games", len(matches))

    result = analyse(puuid, matches, stats)
    Path(args.out).write_text(json.dumps(result, indent=2))

    if result.get("error"):
        raise SystemExit(result["error"])
    s = result["summary"]
    print(f"\n{args.riot_id} -- last {s['games']} ranked games")
    benchmark = f"  (field {s['field_avg']})" if result["field_comparable"] else ""
    print(f"  avg placement {s['avg_placement']}{benchmark}")
    print(f"  top 4 {s['top4_rate']*100:.0f}%   firsts {s['win_rate']*100:.0f}%\n")
    for leak in result["leaks"]:
        mark = {"high": "!!", "medium": "! ", "ok": "  "}[leak["severity"]]
        print(f"{mark} {leak['title']}: {leak['metric']}")
        print(f"     {leak['detail']}\n")
    print(f"written to {args.out}")


if __name__ == "__main__":
    main()
