"""Append only explicit TFT dates from Riot's public Pacific-time schedule."""
import calendar
import logging
import re
from datetime import date, datetime
from html.parser import HTMLParser

import requests

URL = "https://support.riotgames.com/en-us/tft/events/patch-schedule-teamfight-tactics/"
log = logging.getLogger(__name__)
_VERSION = r"[1-9][0-9]*\.[1-9][0-9]*"
_DAY = re.compile(r"((?:" + "|".join(calendar.month_name[1:]) +
                  r") [0-9]{1,2}, [0-9]{4})(?: \([A-Za-z]+\))?")


class _Schedule(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.depth = 0
        self.row = self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.depth += 1
        elif tag == "tr" and self.depth == 1:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == "table":
            self.depth -= 1
            self.cell = self.row = None
        elif tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if len(self.row) == 2:
                label, when = self.row
                patch = re.fullmatch(f"TFT ({_VERSION})", label)
                day = _DAY.fullmatch(when)
                if patch and day:
                    self.rows.append((patch[1], datetime.strptime(day[1], "%B %d, %Y").date().isoformat()))
            self.cell = self.row = None


def _version(patch):
    if not re.fullmatch(_VERSION, patch):
        raise ValueError("invalid TFT version")
    return tuple(map(int, patch.split(".")))


def _extensions(known, rows):
    newest = max(known, key=_version)
    base = previous = _version(newest)
    last = date.fromisoformat(known[newest])
    extra = {}
    for patch, stamp in rows:
        version = _version(patch)
        if patch in known and known[patch] != stamp:
            raise ValueError(f"conflicting date for TFT {patch}")
        if version <= base and not extra:
            continue
        season, number = previous
        day = date.fromisoformat(stamp)
        # Allow a holiday break while rejecting skipped sets or a bad year.
        if (version not in ((season, number + 1), (season + 1, 1))
                or not 0 < (day - last).days <= 42):
            raise ValueError(f"out-of-sequence TFT {patch}")
        extra[patch] = day.isoformat()
        previous, last = version, day
    return extra


def update_schedule(bundled: dict[str, str], cached: dict[str, str]) -> dict[str, str]:
    """Return only verified extensions. Never send the match API credential."""
    previous = {}
    try:
        if isinstance(cached, dict):
            previous = _extensions(bundled, cached.items())
    except (ValueError, TypeError) as exc:
        log.warning("Ignoring invalid cached TFT schedule: %s", exc)

    try:
        response = requests.get(URL, timeout=8, allow_redirects=False)
        response.raise_for_status()
        if response.is_redirect or len(response.content) > 2_000_000:
            raise ValueError("unexpected TFT schedule response")
        table = _Schedule()
        table.feed(response.text)
        table.close()
        if not table.rows:
            raise ValueError("no TFT schedule rows")
        return previous | _extensions(bundled | previous, table.rows)
    except (requests.RequestException, ValueError) as exc:
        log.warning("Using previous TFT schedule: %s", exc)
        return previous
