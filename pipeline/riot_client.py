"""
Rate-limited client for the Riot Teamfight Tactics API.

Endpoints used (all documented at https://developer.riotgames.com/apis):
  tft-league-v1   -> platform routing (na1, euw1, kr, sg2, ...)
  tft-match-v1    -> regional routing (americas, europe, asia, sea)

Development and personal keys are limited to:
  20 requests / 1 second
  100 requests / 2 minutes
HexCall runs on a registered personal key (developer portal app 870684), which
has exactly these limits but, unlike a development key, does not expire.
Use one shared limiter per regional cluster. Additional server or caller limits
can reduce the budget, but never raise it above these ceilings.

The API key is read from the RIOT_API_KEY environment variable. Never hardcode
it -- Riot's security policy explicitly forbids shipping keys in distributed code.
"""

from __future__ import annotations

import math
import os
import time
import threading
import logging
from collections import defaultdict, deque
from email.utils import parsedate_to_datetime
from typing import Any

import requests

log = logging.getLogger("riot")

# Platform -> regional cluster for match-v1.
#
# The SEA and OCE platforms route to their own `sea` cluster, NOT to `asia`.
# This is easy to get wrong and impossible to notice: asking `asia` for an sg2
# player's matches returns HTTP 200 with an empty list, exactly as a player
# with no games would. Verified against the live API -- for the same sg2
# Challenger puuid, `asia` returns [] and `sea` returns their real match ids.
#
# Only kr and jp1 belong to `asia`. Getting this wrong silently produced zero
# SEA matches while every request reported success.
PLATFORM_TO_REGION = {
    "na1": "americas", "br1": "americas", "la1": "americas", "la2": "americas",
    "euw1": "europe", "eun1": "europe", "tr1": "europe", "ru": "europe",
    "kr": "asia", "jp1": "asia",
    "oc1": "sea", "ph2": "sea", "sg2": "sea", "th2": "sea", "tw2": "sea", "vn2": "sea",
}


def account_region(platform: str) -> str:
    """Regional cluster for account-v1, which is NOT the same set as match-v1.

    account-v1 only serves americas, europe and asia -- there is no `sea` host.
    So the two APIs disagree for SEA and OCE platforms: an sg2 player's matches
    live on `sea`, but the Riot ID that finds them resolves on `asia`. Passing
    the match-v1 region straight through, which is the obvious thing to do and
    what this code used to do, sends the lookup to a host that doesn't exist.
    """
    region = PLATFORM_TO_REGION[platform]
    return "asia" if region == "sea" else region


class BudgetExhausted(Exception):
    """No more requests fit before this worker's monotonic deadline."""


def _reported_limits(value: str):
    """Parse Riot's comma-separated count:seconds pairs independently."""
    for pair in value.split(","):
        try:
            count, seconds = map(int, pair.split(":"))
        except ValueError:
            continue
        if count > 0 and seconds > 0:
            yield count, seconds


def _retry_seconds(value: str, fallback: float) -> float:
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        try:
            seconds = parsedate_to_datetime(value).timestamp() - time.time()
        except (TypeError, ValueError, OverflowError, OSError):
            return fallback
    return seconds if math.isfinite(seconds) and seconds >= 0 else fallback


class RateLimiter:
    """One cluster-wide budget and optional tighter windows per API method."""

    def __init__(self, budgets: list[tuple[int, float]] | None = None, *,
                 deadline: float | None = None):
        self.deadline = deadline
        self.requests = self.throttles = 0
        self._resume = 0.0
        self._lock = threading.Lock()
        self._hits = defaultdict(deque)
        self._limits = defaultdict(dict)
        for count, window in [(20, 1.0), (100, 120.0), *(budgets or [])]:
            if count <= 0 or window <= 0 or not math.isfinite(window):
                raise ValueError("request windows must be positive and finite")
            self._restrict("app", count, window)

    def _restrict(self, scope, count, window):
        limits = self._limits[scope]
        limits[window] = min(count, limits.get(window, count))

    def observe(self, method, headers):
        # Every attempt is already recorded, including the request that
        # first reveals a method limit. Never discard a previous restriction.
        with self._lock:
            for scope, key in (("app", "X-App-Rate-Limit"), (method, "X-Method-Rate-Limit")):
                for count, seconds in _reported_limits(headers.get(key, "")):
                    self._restrict(scope, count, seconds)

    def defer(self, seconds: float, *, throttled: bool = False):
        with self._lock:
            if throttled:
                self.throttles += 1
            self._resume = max(self._resume, time.monotonic() + seconds)
            if self.deadline is not None and self._resume >= self.deadline:
                raise BudgetExhausted("regional retry would pass collection deadline") from None

    def timeout(self, maximum: float) -> float:
        if self.deadline is None:
            return maximum
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise BudgetExhausted("regional collection deadline reached")
        return min(remaining, maximum)

    def acquire(self, method: str = "") -> None:
        while True:
            with self._lock:
                now = time.monotonic()
                resume = max(now, self._resume)
                for scope in ("app", method):
                    hits, limits = self._hits[scope], self._limits[scope]
                    longest = max(120, max(limits, default=0))
                    while hits and now - hits[0] > longest:
                        hits.popleft()
                    for window, limit in limits.items():
                        if len(hits) >= limit:
                            resume = max(resume, hits[-limit] + window + 0.01)
                if self.deadline is not None and resume >= self.deadline:
                    raise BudgetExhausted("no request fits before regional collection deadline")
                if resume <= now:
                    self._hits["app"].append(now)
                    self._hits[method].append(now)
                    self.requests += 1
                    return
            time.sleep(resume - now)


class RiotTFTClient:
    def __init__(self, api_key: str | None = None, limiter: RateLimiter | None = None,
                 max_retries: int = 5):
        self.api_key = api_key or os.environ.get("RIOT_API_KEY")
        if not self.api_key:
            raise RuntimeError(
                "No API key. Set RIOT_API_KEY in your environment "
                "(get one at https://developer.riotgames.com)."
            )
        self.limiter = limiter or RateLimiter()
        self.max_retries = max_retries
        self.session = requests.Session()
        self.session.headers.update({"X-Riot-Token": self.api_key})

    # ---------------- core request ----------------

    def _get(self, host: str, path: str, params: dict | None = None, *, method: str = "") -> Any:
        url = f"https://{host}{path}"
        for attempt in range(self.max_retries):
            self.limiter.acquire(method)
            backoff = 2 ** min(attempt, 5)
            try:
                r = self.session.get(url, params=params, timeout=self.limiter.timeout(15),
                                     allow_redirects=False)
            except requests.RequestException as e:
                log.warning("network error %s on %s (attempt %d)", type(e).__name__, host, attempt + 1)
                self.limiter.defer(backoff)
                continue

            self.limiter.observe(method, r.headers)
            if r.status_code == 200:
                return r.json()
            if r.status_code == 429:
                # Persist the cooldown even when the last attempt failed and
                # the next caller on this cluster is a different platform.
                wait = _retry_seconds(r.headers.get("Retry-After", ""), max(5, backoff))
                log.warning("429 on %s, pausing region for %.1fs", host, wait + 0.5)
                self.limiter.defer(wait + 0.5, throttled=True)
                continue
            if r.status_code == 404:
                return None
            if 500 <= r.status_code < 600:
                log.warning("server %d, backing off", r.status_code)
                self.limiter.defer(max(backoff, _retry_seconds(r.headers.get("Retry-After", ""), backoff)))
                continue
            if r.status_code in (401, 403):
                raise RuntimeError(
                    f"{r.status_code} from Riot -- key is invalid or expired. "
                    "Development keys expire every 24 hours; a registered "
                    "product key does not, so if RIOT_API_KEY holds one, check "
                    "it has not been regenerated on developer.riotgames.com."
                )
            # The request path may contain a player's PUUID or Riot ID.
            raise RuntimeError(f"unexpected HTTP {r.status_code} from {host}")
        raise RuntimeError(f"gave up on {host} after {self.max_retries} attempts")

    # ---------------- account-v1 ----------------

    def account_by_riot_id(self, region: str, game_name: str, tag_line: str) -> dict | None:
        """Riot ID -> account (incl. puuid). region in {americas, europe, asia}.

        Summoner names were retired in favour of Riot IDs (gameName#tagLine),
        so this is the correct entry point for "look up my account".
        """
        from urllib.parse import quote
        return self._get(
            f"{region}.api.riotgames.com",
            f"/riot/account/v1/accounts/by-riot-id/{quote(game_name)}/{quote(tag_line)}",
            method="account",
        )

    # ---------------- tft-league-v1 ----------------

    def apex_league(self, platform: str, tier: str) -> dict | None:
        """tier in {challenger, grandmaster, master}. Returns a LeagueListDTO."""
        return self._get(f"{platform}.api.riotgames.com",
                         f"/tft/league/v1/{tier}", method="apex")

    def league_entries(self, platform: str, tier: str, division: str,
                       page: int = 1, queue: str = "RANKED_TFT") -> list | None:
        """Non-apex tiers, e.g. tier=DIAMOND division=I. Paginated."""
        return self._get(
            f"{platform}.api.riotgames.com",
            f"/tft/league/v1/entries/{tier}/{division}",
                         {"queue": queue, "page": page}, method="league_entries",
        )

    # ---------------- tft-match-v1 ----------------

    def match_ids(self, platform: str, puuid: str, count: int = 20,
                  start: int = 0, start_time: int | None = None) -> list[str] | None:
        region = PLATFORM_TO_REGION[platform]
        params: dict[str, Any] = {"count": count, "start": start}
        if start_time:
            params["startTime"] = start_time
        return self._get(f"{region}.api.riotgames.com",
                         f"/tft/match/v1/matches/by-puuid/{puuid}/ids", params, method="match_ids")

    def match(self, platform: str, match_id: str) -> dict | None:
        region = PLATFORM_TO_REGION[platform]
        return self._get(f"{region}.api.riotgames.com",
                         f"/tft/match/v1/matches/{match_id}", method="match")
