"""
Static data from Data Dragon -- Riot's official, key-free CDN.

The match API gives you IDs like 'TFT17_Augment_RichGetRicher' and
'TFT17_Xayah'. Data Dragon turns those into display names and icon paths.
No API key needed, no rate limit, and it's the officially sanctioned source
for assets, so use it rather than scraping names off a stats site.

Note from Riot's docs: Data Dragon updates are a manual process on their side,
so it is "not always updated immediately after a patch." Cache what you get and
fall back to prettifying the raw ID when a brand-new augment is missing.

Community Dragon supplies richer legacy set data. Since Set 19, Riot's
Unreal exports include the live roster, champion costs, square portraits
and augment descriptions even when the legacy mirror lacks that set. A
curated reference fills in missing champion details for a matching roster.
"""

from __future__ import annotations

import html
import json
import logging
import re
import time
from pathlib import Path

import requests

log = logging.getLogger("static_data")

DDRAGON = "https://ddragon.leagueoflegends.com"
CACHE = Path("ddragon_cache")

# Community Dragon: unofficial but far more complete than Data Dragon for TFT.
# Data Dragon's tft-item.json is name + icon only -- no description, no stat
# values, no crafting recipe. CDragon's bundle has all three, keyed by the
# same "TFT_Item_..." apiName the match API and Data Dragon both use, so it
# joins cleanly onto the resolver without any fuzzy matching.
CDRAGON_TFT_URL = "https://raw.communitydragon.org/latest/cdragon/tft/en_us.json"
CDRAGON_CACHE = CACHE / "cdragon_tft.json"

# CDragon references game assets by their internal path ("ASSETS/Characters/
# .../Foo.tex"). The served copy is lowercased and transcoded to PNG under
# /latest/game/, so this turns an internal path into a fetchable URL. Used for
# champion ability icons, which Data Dragon does not publish at all.
CDRAGON_ASSET_BASE = "https://raw.communitydragon.org/latest/game/"

# Item description templates reference stat values as "@FieldName@" or
# "@FieldName*100@", where FieldName is a key in the item's own `effects`
# dict. This turns "Gain @BonusPercentHP*100@% max Health." into
# "Gain 18% max Health." using the item's actual numbers. Some templates
# also reference other transclusions we don't have data for (e.g.
# "@TFTUnitProperty.:TFT_Augment_TragicalBlade_TRAKey@") -- match any @...@
# span so those get stripped too, rather than only well-formed stat tokens
# and leaving the rest as literal template syntax in the rendered text.
_STAT_TOKEN = re.compile(r"@([^@]+)@")
_SIMPLE_FIELD = re.compile(r"^([A-Za-z0-9_]+)(?:\*(-?[\d.]+))?$")
_TAG = re.compile(r"<[^>]+>")
_ICON_TOKEN = re.compile(r"%i:[^%]*%")
_KEYWORD_BLOCK = re.compile(r"\{\{[^}]+\}\}")
_HASH_KEY = re.compile(r"^\{[0-9a-f]+\}$")
_EMPTY_PARENS = re.compile(r"\(\s*\)")
_MULTI_SPACE = re.compile(r"[ \t]{2,}")
_SPACE_BEFORE_PUNCT = re.compile(r"\s+([.,;:!?%])")

# Human labels for the most common effect keys. Anything not listed here
# falls back to a prettified version of the raw key -- good enough for the
# long tail of item-specific fields (e.g. "ShieldHealthPercent").
STAT_LABELS = {
    "AD": "Attack Damage", "AP": "Ability Power", "AS": "Attack Speed",
    "Armor": "Armor", "MagicResist": "Magic Resist", "Health": "Health",
    "Mana": "Mana", "CritChance": "Crit Chance", "CritDamageToGive": "Crit Damage",
    "LifeSteal": "Life Steal", "StatOmnivamp": "Omnivamp", "DodgeChance": "Dodge Chance",
    "BonusPercentHP": "Bonus Max Health",
}


# How long a CDragon download stays usable. Unlike Data Dragon, whose files are
# cached under their version number, CDragon's URLs point at "latest" -- so a
# cache that never expires pins every catalogue to whatever was live the day it
# was written. Across a set rollover that is the wrong set entirely: live_set()
# falls back to the highest set in the stale file, and a Set 18 build ships the
# Set 17 roster, traits, augments and planner codes without any error.
CDRAGON_MAX_AGE = 24 * 3600


def _cached_json(path: Path, url: str) -> dict:
    """A CDragon file, refetched once the cached copy is older than a day.

    A failed refetch falls back to the stale copy: slightly old reference data
    beats a build that loses its catalogues because CDragon had a bad minute.
    """
    if path.exists() and time.time() - path.stat().st_mtime < CDRAGON_MAX_AGE:
        return json.loads(path.read_text())
    try:
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        raw = r.json()
    except (requests.RequestException, ValueError):
        if path.exists():
            log.warning("refetch of %s failed; using the cached copy", url)
            return json.loads(path.read_text())
        raise
    CACHE.mkdir(exist_ok=True)
    path.write_text(json.dumps(raw))
    return raw


def _fetch_cdragon_raw() -> dict:
    return _cached_json(CDRAGON_CACHE, CDRAGON_TFT_URL)


# Planner IDs are assigned per set. The legacy mirror does not publish the
# Unreal roster, so use the verified Set 19 lookup keyed by exact character ID.
PLANNER_REFERENCE = Path(__file__).with_name("reference") / "planner-set19.json"
CDRAGON_TEAMPLANNER_URL = (
    "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/"
    "global/default/v1/tftchampions-teamplanner.json"
)
TEAMPLANNER_CACHE = CACHE / "tft_teamplanner.json"


def team_planner_codes(set_number: int | str | None = None) -> dict[str, int]:
    """{character_id: team planner code} for one set."""
    if str(set_number) == "19":
        try:
            reference = json.loads(PLANNER_REFERENCE.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            log.warning("Set 19 planner lookup unavailable (%s)", exc)
            return {}
        if not isinstance(reference, dict) or reference.get("set") != 19:
            return {}
        codes = reference.get("codes")
        if (not isinstance(codes, dict)
                or any(type(v) is not int or not 0 < v <= 0xFFF for v in codes.values())
                or len(set(codes.values())) != len(codes)):
            return {}
        return codes

    if set_number is not None and (not str(set_number).isdigit() or int(set_number) > 18):
        return {}
    raw = _cached_json(TEAMPLANNER_CACHE, CDRAGON_TEAMPLANNER_URL)
    key = f"TFTSet{set_number}" if set_number is not None else None
    if key is None:
        keys = [k for k in raw if k.startswith("TFTSet") and k[6:].isdigit()]
        key = max(keys, key=lambda k: int(k[6:])) if keys else None
    if not key or key not in raw or int(key[6:]) > 18:
        return {}
    return {c["character_id"]: c["team_planner_code"] for c in raw[key]
            if c.get("character_id") and c.get("team_planner_code")}


def team_planner_code(champion_ids: list[str], codes: dict[str, int],
                      set_number: int | str, max_units: int = 10) -> str | None:
    """Encode a team in board order using the format verified for its set."""
    if str(set_number) == "19":
        # v2 has exactly ten slots. Only unused trailing slots may be blank.
        if not 0 < len(champion_ids) <= min(10, max_units):
            return None
        slots = [codes.get(cid) for cid in champion_ids]
        if (any(type(v) is not int or not 0 < v <= 0xFFF for v in slots)
                or len(set(slots)) != len(slots)):
            return None
        body = "".join(f"{v:03x}" for v in slots).ljust(30, "0")
        return f"02{body}TFTSet19"

    if not str(set_number).isdigit() or int(set_number) > 18:
        return None
    # Legacy v1 omits zero slots and PvE units.
    body = "".join(f"{codes[c]:02x}" for c in champion_ids[:max_units]
                   if codes.get(c))
    if not body:
        return None
    return f"01{body}TFTSet{set_number}"


def cdragon_asset(path: str | None) -> str | None:
    """Internal CDragon asset path -> fetchable PNG URL."""
    if not path:
        return None
    p = path.lower()
    for ext in (".tex", ".dds"):
        if p.endswith(ext):
            p = p[: -len(ext)] + ".png"
            break
    return CDRAGON_ASSET_BASE + p.lstrip("/")


def live_set(raw: dict, set_number: int | str | None = None) -> dict:
    """The setData block for one TFT set.

    Each set ships several mutator variants (base plus "_PVEMODE"/"_PAIRS" for
    side modes) that share a roster; only the plain "TFTSet17"-style mutator is
    the real one. Defaults to the highest-numbered set present, so this keeps
    working across a set rollover without a code change -- pass set_number to
    pin it to whatever set the match store actually holds.
    """
    sets = [s for s in raw.get("setData", [])
            if s.get("number") is not None and s.get("mutator") == f"TFTSet{s['number']}"]
    if not sets:
        return {}
    if set_number is not None:
        for s in sets:
            if str(s["number"]) == str(set_number):
                return s
        return {}
    return max(sets, key=lambda s: int(s["number"]))


# Augment rarity is Silver/Gold/Prismatic, and CDragon does not publish it as a
# field. It is, however, encoded in the icon filename as a trailing numeral --
# "BodyguardsTraining_II.tex" is the Gold cut, "Exiles2.tex" the same idea in
# arabic. Some augments carry it only in their display name ("Exiles II").
# Checking all three resolves 270 of the 274 augments in the Set 17 pool; the
# remainder are malformed placeholder rows in CDragon's own data (their `name`
# is a description string) and degrade to an unlabelled rarity rather than a
# wrong one.
AUGMENT_RARITY = {1: "Silver", 2: "Gold", 3: "Prismatic"}

_ROMAN = {"I": 1, "II": 2, "III": 3}
_ICON_ROMAN = re.compile(r"[_-](I{1,3})$")
_ICON_ARABIC = re.compile(r"([123])$")
_NAME_ROMAN = re.compile(r"\s(I{1,3})$")


_FAMILY_SUFFIX = re.compile(r"(\s+I{1,3}|\++)$")


def _augment_family(name: str) -> str:
    """Strip the tier marker so variants of one augment group together.

    "Exiles I"/"Exiles II" and "Heroic Grab Bag"/"+"/"++" are the same augment
    at different rarities. Applied repeatedly because a name can carry both
    forms ("Band of Thieves II++").
    """
    prev = None
    while prev != name:
        prev = name
        name = _FAMILY_SUFFIX.sub("", name).strip()
    return name


def _augment_rarity(entry: dict) -> int | None:
    stem = (entry.get("icon") or "").split("/")[-1].rsplit(".", 1)[0]
    m = _ICON_ROMAN.search(stem)
    if m:
        return _ROMAN[m.group(1)]
    m = _ICON_ARABIC.search(stem)
    if m:
        return int(m.group(1))
    m = _NAME_ROMAN.search(entry.get("name") or "")
    if m:
        return _ROMAN[m.group(1)]
    return None


def _fetch_cdragon_items() -> dict[str, dict]:
    """{apiName: {name, desc, effects, composition}} for every TFT item CDragon
    knows about, across all sets (a component like B.F. Sword is set-agnostic,
    and a composition list may reference it regardless of what set is live)."""
    raw = _fetch_cdragon_raw()
    out = {}
    for it in raw.get("items", []):
        api_name = it.get("apiName")
        if not api_name or it.get("isAugment"):
            continue
        out[api_name] = {
            "name": it.get("name"),
            "desc": it.get("desc") or "",
            "effects": it.get("effects") or {},
            "composition": it.get("composition") or [],
            "icon": it.get("icon"),
        }
    return out


def _fmt_stat(value: float) -> str:
    return str(int(value)) if float(value).is_integer() else f"{value:.2f}".rstrip("0").rstrip(".")


def render_description(desc: str, effects: dict) -> str:
    """Turn a CDragon description template into plain, readable text."""
    text = desc.replace("<br>", "\n").replace("<br/>", "\n")
    text = _KEYWORD_BLOCK.sub("", text)   # unresolvable glossary transclusions
    text = _TAG.sub("", text)             # <TFTKeyword>, <tftitemrules>, etc.
    text = _ICON_TOKEN.sub("", text)      # %i:scaleAD% inline-icon markers

    def sub(m: re.Match) -> str:
        field_match = _SIMPLE_FIELD.match(m.group(1))
        if not field_match:
            return ""
        field, mult = field_match.groups()
        val = effects.get(field)
        if val is None:
            return ""
        if mult:
            val = val * float(mult)
        return _fmt_stat(val)

    text = _STAT_TOKEN.sub(sub, text)

    # Tidy up after the substitutions. Riot's templates pair a value with a
    # scaling icon -- "@ModifiedDamage@&nbsp;(%i:scaleAP%)" -- and champion
    # abilities reference computed values that aren't in the variables table
    # at all, so stripping those leaves behind entity escapes, hollow "()"
    # pairs and doubled spaces. Without this the text reads
    # "dealing  () bonus true damage".
    text = html.unescape(text).replace("\xa0", " ")
    text = _EMPTY_PARENS.sub("", text)
    text = _MULTI_SPACE.sub(" ", text)
    text = _SPACE_BEFORE_PUNCT.sub(r"\1", text)
    return "\n".join(line.strip() for line in text.split("\n") if line.strip())


# Only the fixed set of "headline" stats TFT tooltips show as icon badges.
# Everything else in `effects` (HealthThreshold, ShieldDuration, ...) exists
# purely to be substituted into the passive-ability text, not shown standalone
# -- render_description() already inlines those, so listing them again here
# would just repeat the same number out of context.
#
# Riot's own data is inconsistent about scale for percent-based stats: some
# items store 35% as 0.35 (a fraction), others store it as 35.0 (already the
# percent number). PERCENT_STATS marks which keys are percent-based *in
# concept*; the <= 1 check below normalizes whichever scale Riot used for that
# particular item into one consistent display. AP, Armor, Health etc. are
# flat point values in TFT, not percentages, so they're deliberately excluded.
PERCENT_STATS = {"AD", "AS", "CritChance", "LifeSteal", "StatOmnivamp",
                  "DodgeChance", "BonusPercentHP"}


def stat_rows(effects: dict) -> list[dict]:
    """[{key, label, value}] for the headline stats this item grants.

    `key` is the raw effect name (AD, Armor, ...) and is what the client keys
    its per-stat colours off -- label text is display copy and would break the
    colour mapping the moment it were reworded or localised.
    """
    rows = []
    for key in STAT_LABELS:
        val = effects.get(key)
        if val is None:
            continue
        pct = key in PERCENT_STATS
        display = val * 100 if pct and val <= 1 else val
        rows.append({"key": key, "label": STAT_LABELS[key],
                     "value": f"{_fmt_stat(display)}{'%' if pct else ''}"})
    return rows


def latest_version() -> str:
    return requests.get(f"{DDRAGON}/api/versions.json", timeout=15).json()[0]


def _fetch(version: str, filename: str, locale: str = "en_US") -> dict:
    CACHE.mkdir(exist_ok=True)
    cached = CACHE / f"{version}_{locale}_{filename}"
    if cached.exists():
        return json.loads(cached.read_text())
    url = f"{DDRAGON}/cdn/{version}/data/{locale}/{filename}"
    data = requests.get(url, timeout=30).json()
    cached.write_text(json.dumps(data))
    return data


def load_all(version: str | None = None, locale: str = "en_US") -> dict:
    v = version or latest_version()
    return {
        "version": v,
        "augments": _fetch(v, "tft-augments.json", locale).get("data", {}),
        "champions": _fetch(v, "tft-champion.json", locale).get("data", {}),
        "traits": _fetch(v, "tft-trait.json", locale).get("data", {}),
        "items": _fetch(v, "tft-item.json", locale).get("data", {}),
        # Base League of Legends roster, keyed by simple champion id ("Fiora",
        # "MasterYi"). TFT champion art is set-specific and Data Dragon only
        # publishes the *current* set -- if the pipeline's TFT set number is
        # ahead of what Data Dragon has shipped (e.g. a brand-new set, or the
        # synthetic demo data), tft-champion.json won't have a matching entry.
        # This gives every unit a real, recognizable portrait as a fallback,
        # since nearly every TFT champion is a reskinned LoL champion sharing
        # the same underlying id.
        "lol_champions": _fetch(v, "champion.json", locale).get("data", {}),
    }


# Set 18 dropped the "TFT<n>_" prefix every earlier set used for a "DA_" one,
# and not in one shape: the match API returns "DA_18_Alistar" and "DA_Vi18"
# side by side, sometimes with a variant suffix ("DA_Nidalee18_AP").
_TFT_PREFIX = re.compile(r"^TFT\d*_?", re.I)
_DA_NUMBERED = re.compile(r"^DA_\d+_")
_DA_SUFFIXED = re.compile(r"^DA_([A-Za-z]+?)\d+(?=_|$)")


def strip_set_affixes(raw_id: str) -> str:
    """The id with its set marker removed, in any of the shapes Riot uses.

    'TFT17_Akali' / 'DA_18_Alistar' / 'DA_Vi18' -> 'Akali' / 'Alistar' / 'Vi'.
    """
    if _DA_NUMBERED.match(raw_id):
        return _DA_NUMBERED.sub("", raw_id)
    if raw_id.startswith("DA_"):
        return _DA_SUFFIXED.sub(r"\1", raw_id).removeprefix("DA_")
    return _TFT_PREFIX.sub("", raw_id)


def prettify_id(raw_id: str) -> str:
    """Fallback for IDs Data Dragon hasn't published yet.
    'TFT17_Augment_RichGetRicher' -> 'Rich Get Richer'

    The prefix strip is case-insensitive because Riot does not emit ids
    consistently: alongside 'TFT17_Akali' the match API returns
    'tft17_bardfollower', which a case-sensitive pattern leaves untouched and
    renders as 'tft17 bardfollower' in front of the user. All-lowercase words
    are then capitalised, since the camelCase splitter has nothing to work with
    on an id that never had any. Words that already carry capitals are left
    alone -- title-casing them would turn 'LeBlanc' into 'Leblanc'.
    """
    s = strip_set_affixes(raw_id)
    s = re.sub(r"^(Augment_|Item_)", "", s, flags=re.I)
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", s)
    s = s.replace("_", " ").strip()
    return " ".join(w.capitalize() if w.islower() else w for w in s.split())


class NameResolver:
    """Maps raw API IDs -> display names, with a graceful fallback."""

    def __init__(self, static: dict):
        self.static = static
        self._misses: set[str] = set()
        self._lol_by_lower = {k.lower(): k for k in static.get("lol_champions", {})}
        # Loaded lazily by item_icon() on the first Data Dragon miss; None
        # means "not attempted yet", {} means "attempted and unavailable".
        self._cdragon_items: dict[str, dict] | None = None
        self._cdragon_index: dict[str, dict[str, dict]] | None = None

    def _cdragon(self) -> dict[str, dict[str, dict]]:
        """Community Dragon's records, indexed like the Data Dragon tables.

        Data Dragon can know a set's traits and still miss its champions and
        items entirely -- Set 18 shipped that way, under the new "DA_" ids, and
        every unit fell through to a prettified id with no portrait. CDragon
        carries the same apiNames for all four tables, across every set, so it
        is the fallback before prettifying rather than only for item icons.
        """
        if self._cdragon_index is None:
            index: dict[str, dict[str, dict]] = {
                "champions": {}, "traits": {}, "items": {}, "augments": {}}
            try:
                raw = _fetch_cdragon_raw()
            except Exception:  # noqa: BLE001
                raw = {}
            for s in raw.get("setData", []):
                for c in s.get("champions") or []:
                    if c.get("apiName") and c.get("name"):
                        index["champions"].setdefault(c["apiName"], c)
                for t in s.get("traits") or []:
                    if t.get("apiName") and t.get("name"):
                        index["traits"].setdefault(t["apiName"], t)
            for it in raw.get("items", []):
                if it.get("apiName") and it.get("name"):
                    table = "augments" if it.get("isAugment") else "items"
                    index[table].setdefault(it["apiName"], it)
            self._cdragon_index = index
        return self._cdragon_index

    def _lookup(self, table: str, raw_id: str) -> str:
        entry = self.static.get(table, {}).get(raw_id)
        if entry and entry.get("name"):
            return entry["name"]
        cd = self._cdragon()[table].get(raw_id)
        if cd:
            return cd["name"]
        self._misses.add(f"{table}:{raw_id}")
        return prettify_id(raw_id)

    def augment(self, raw_id: str) -> str:
        return self._lookup("augments", raw_id)

    def champion(self, raw_id: str) -> str:
        return self._lookup("champions", raw_id)

    def item(self, raw_id: str) -> str:
        return self._lookup("items", raw_id)

    def trait(self, raw_id: str) -> str:
        return self._lookup("traits", raw_id)

    def item_icon(self, raw_id: str) -> str | None:
        """Item icon, falling back to Community Dragon.

        Data Dragon's tft-item.json doesn't cover every id the match API
        returns -- Riot keeps legacy internal names for some items (Giant
        Slayer ships as TFT_Item_MadredsBloodrazor, Sunfire Cape as
        TFT_Item_RedBuff) and drops others between sets. A miss here renders
        as a blank grey square in the UI, so fall through to CDragon, which
        carries the same ids with its own art.
        """
        icon = self.icon_url("items", raw_id)
        if icon:
            return icon
        if self._cdragon_items is None:
            try:
                self._cdragon_items = _fetch_cdragon_items()
            except Exception:
                self._cdragon_items = {}
        cd = self._cdragon_items.get(raw_id)
        return cdragon_asset(cd.get("icon")) if cd else None

    def icon_url(self, table: str, raw_id: str) -> str | None:
        entry = self.static.get(table, {}).get(raw_id)
        if not entry:
            return None
        folder = {"augments": "tft-augment", "champions": "tft-champion",
                  "items": "tft-item", "traits": "tft-trait"}[table]
        image = entry.get("image") or {}
        filename = image.get("icon") if table == "champions" else None
        filename = filename or image.get("full")
        if not filename:
            return None
        return f"{DDRAGON}/cdn/{self.static['version']}/img/{folder}/{filename}"

    def champion_portrait(self, raw_id: str) -> str | None:
        """Real champion square icon, falling back to the base LoL roster.

        TFT champion art (tft-champion.json) only exists for whatever set
        Data Dragon currently has published. When the pipeline's data is for
        a set Data Dragon doesn't have yet, fall back to the plain LoL
        champion square icon -- same character, always available, and far
        better than a blank tile.
        """
        icon = self.icon_url("champions", raw_id)
        if icon:
            return icon
        cd = self._cdragon()["champions"].get(raw_id) or {}
        art = cd.get("squareIcon") or cd.get("tileIcon") or cd.get("icon")
        if art:
            return cdragon_asset(art)
        name = strip_set_affixes(raw_id).split("_")[0]
        key = self._lol_by_lower.get(name.lower())
        if not key:
            return None
        full = self.static["lol_champions"][key]["image"]["full"]
        return f"{DDRAGON}/cdn/{self.static['version']}/img/champion/{full}"

    @property
    def unresolved(self) -> list[str]:
        """Check this after a run -- a spike means Data Dragon lags the patch."""
        return sorted(self._misses)


# Set 19's Unreal item export names the emblems but omits the component pairs.
# Only these 16 are craftable. The two columns are Spatula and Frying Pan.
# https://www.tftclimb.com/en/cheatsheet/tft-emblems (Prismatic Tour)
# https://noxutft.com/tft-cheat-sheet (Set 19)
_SET19_EMBLEMS = json.loads(
    (Path(__file__).with_name("reference") / "emblems-set19.json").read_bytes()
)


def _complete_set19_emblem_recipes(items: dict[str, dict]) -> None:
    """Fill only missing recipes using names and icons from this release."""
    for part, pair in _SET19_EMBLEMS.items():
        for tool, emblem_id in zip(("Spatula", "FryingPan"), pair):
            emblem = items.get(emblem_id)
            if not emblem or emblem.get("recipe"):
                continue
            # Prodigy's published match ID is a generic placeholder.
            if emblem_id == "TFT_Emblem_CHANGEME" and emblem.get("name") != "Prodigy Emblem":
                continue
            ids = [f"DA_Component_{tool}", f"DA_Component_{part}"]
            if all(items.get(cid, {}).get("name") for cid in ids):
                emblem["recipe"] = [
                    {"id": cid, "name": items[cid]["name"], "icon": items[cid].get("icon")}
                    for cid in ids
                ]


def build_item_meta(resolver: NameResolver) -> dict[str, dict]:
    """Tooltip content for every item the pipeline knows an icon for: name,
    description, headline stats, and crafting recipe.

    Names and icons come from Data Dragon (via resolver, already the source
    of truth elsewhere in this app); description/stats/recipe come from
    Community Dragon, since Data Dragon's tft-item.json omits all three. A
    CDragon miss (rate-limited, network down, item not in their bundle yet)
    degrades that one item to icon-only rather than failing the whole build.
    """
    try:
        cdragon = _fetch_cdragon_items()
    except Exception:
        cdragon = {}

    # Union of both catalogues, not just Data Dragon's. Match data contains
    # items Data Dragon's tft-item.json never lists -- Radiant variants
    # (TFT5_Item_*Radiant), Artifacts, and set-specific items like Set 17's
    # Anima Squad tier-2s. Iterating Data Dragon alone left those with no name,
    # icon or description, so they surfaced in the UI as prettified ids
    # ("Anima Squad Item Tier2 Annihilator") with blank tooltips.
    out = {}
    for item_id in set(resolver.static.get("items", {})) | set(cdragon):
        entry = {
            "name": resolver.item(item_id),
            "icon": resolver.item_icon(item_id),
        }
        cd = cdragon.get(item_id)
        if cd and cd.get("name"):
            # CDragon is the better name source for anything Data Dragon lacks,
            # where resolver.item() can only fall back to prettifying the id.
            if item_id not in resolver.static.get("items", {}):
                entry["name"] = cd["name"]
        if cd:
            entry["description"] = render_description(cd["desc"], cd["effects"])
            entry["stats"] = stat_rows(cd["effects"])
            entry["recipe"] = [
                {"id": c, "name": resolver.item(c), "icon": resolver.item_icon(c)}
                for c in cd["composition"]
            ]
        out[item_id] = entry
    if _unreal_catalogue(resolver, 19):
        _complete_set19_emblem_recipes(out)
    return out


# CDragon's per-champion `role` combines a damage type prefix (AD/AP/H, the
# last for "hybrid") with a combat archetype (Carry/Fighter/Tank/Caster/
# Reaper/Specialist). Group by archetype so a single filter can find
# both AD and AP tanks.
ROLE_GROUPS = {
    "Carry": "Carry", "Fighter": "Fighter", "Tank": "Tank",
    "Caster": "Caster", "Reaper": "Reaper", "Specialist": "Specialist",
}


def _role_group(raw_role: str | None) -> str | None:
    if not raw_role:
        return None
    for suffix, group in ROLE_GROUPS.items():
        if raw_role.endswith(suffix):
            return group
    return None


def _unreal_catalogue(resolver: NameResolver, set_number: int | str | None) -> dict:
    """Use Riot's single-set exports only when the entire roster identifies the set.

    load_all() reads one release for every table. Its CDN version can be a
    League patch (16.24.1 for Set 19), so check the actual champion IDs.
    Augments, unlike champions, can retain IDs from earlier sets.
    """
    tables = resolver.static
    champions = tables.get("champions", {})
    if not champions or not str(set_number).isdigit() or int(set_number) < 19:
        return {}
    # DA_19_Ahri, DA_Akali_TrueDamage19 and DA_Seraphine19_Indie.
    marker = re.compile(rf"^DA_(?:{set_number}_|[a-zA-Z_]+{set_number}(?:_|$))")
    if not all(marker.match(key) for key in champions):
        return {}
    augments = {k: v for k, v in tables.get("augments", {}).items()
                if k.startswith("DA_") and v.get("name") and v.get("description")}
    return {
        "champions": champions,
        "traits": {k: v for k, v in tables.get("traits", {}).items() if marker.match(k)},
        "augments": augments if any(marker.match(k) for k in augments) else {},
    }


def build_trait_meta(resolver: NameResolver, set_number: int | str | None = None) -> dict[str, dict]:
    """Trait icons and breakpoints for the live set.

    Keyed by BOTH the internal apiName and the display name, pointing at the
    same record. The match API reports traits by apiName ("TFT17_AnimaSquad"),
    but a comp signature is built from whatever `name` the participant carried,
    and the demo generator uses display names -- so a single-keying scheme
    would leave one of the two callers unable to find an icon. Aliasing costs
    a few KB and removes the lookup problem entirely.

    `breakpoints` is [{units, style}] where style is Riot's tier ramp
    (1 bronze, 2 silver, 3 gold, 4 prismatic). The client picks the highest
    breakpoint a board actually hit to colour the badge the way the game does.
    """
    try:
        raw = _fetch_cdragon_raw()
    except Exception:
        raw = {}

    live = live_set(raw, set_number)
    cd_traits = {t["apiName"]: t for t in live.get("traits", [])
                 if t.get("apiName")}
    dd_traits = resolver.static.get("traits", {})
    if not live:
        cd_traits = _unreal_catalogue(resolver, set_number).get("traits", {})

    out: dict[str, dict] = {}
    for api_name, cd in cd_traits.items():
        dd = dd_traits.get(api_name)
        name = (dd or {}).get("name") or cd.get("name")
        icon = resolver.icon_url("traits", api_name) or cdragon_asset(cd.get("icon"))
        breakpoints = sorted(
            ({"units": e["minUnits"], "style": e.get("style", 0)}
             for e in cd.get("effects", []) if e.get("minUnits")),
            key=lambda b: b["units"],
        )
        record = {"name": name, "icon": icon, "breakpoints": breakpoints,
                  "description": render_description(cd.get("desc") or "", {})}
        out[api_name] = record
        if name:
            out.setdefault(name, record)
    return out


def build_augment_meta(resolver: NameResolver, set_number: int | str | None = None) -> dict[str, dict]:
    """Every augment in the live set's pool -- name, icon, rarity, description
    and associated traits.

    This is the full catalogue (274 augments for Set 17), deliberately not
    limited to the ones the crawl happened to observe. A stats slice only
    contains augments that cleared the sample floor, so driving the augment
    list off the stats alone silently hides most of the game -- an augment you
    were just offered is missing precisely because it is rare. The client
    joins measured stats onto this and shows the rest as unmeasured.

    Note the pool spans past sets: TFT reuses augments, so a Set 17 lobby
    offers plenty of "TFT10_..."/"TFT11_..." ids. Reading setData's own
    augment list rather than filtering ids by set prefix is what keeps those.
    """
    try:
        raw = _fetch_cdragon_raw()
    except Exception:
        raw = {}

    live = live_set(raw, set_number)
    if live:
        pool = live.get("augments") or []
        by_api = {i["apiName"]: i for i in raw.get("items", [])
                  if i.get("isAugment") and i.get("apiName")}
        champ_names = {c["name"]: c["apiName"] for c in live.get("champions", [])
                       if c.get("name") and c.get("traits")}
        trait_names = {t["name"]: t["apiName"] for t in live.get("traits", []) if t.get("name")}
    else:
        tables = _unreal_catalogue(resolver, set_number)
        pool = tables.get("augments", {})
        by_api = {}
        champ_names = {c["name"]: k for k, c in tables.get("champions", {}).items() if c.get("name")}
        trait_names = {t["name"]: k for k, t in tables.get("traits", {}).items() if t.get("name")}

    out = {}
    for aug_id in pool:
        entry = {
            "name": resolver.augment(aug_id),
            "icon": resolver.icon_url("augments", aug_id),
        }
        cd = by_api.get(aug_id)
        if cd:
            rank = _augment_rarity(cd)
            entry["rarity"] = AUGMENT_RARITY.get(rank)
            entry["rarity_rank"] = rank
            entry["description"] = render_description(cd.get("desc") or "", cd.get("effects") or {})
            entry["traits"] = cd.get("associatedTraits") or []
            if not entry["icon"]:
                entry["icon"] = cdragon_asset(cd.get("icon"))
        elif not live:
            # These files lack rarity. Numerals in names indicate variants
            # and cannot reliably distinguish Silver, Gold and Prismatic.
            entry["description"] = render_description(pool[aug_id]["description"], {})

        # What this augment is actually tied to. Riot publishes
        # associatedTraits for only 6 of the 274 augments in the pool, so the
        # rest is recovered by matching the effect text against the live set's
        # champion and trait names -- "Gain a Nasus" is an unambiguous
        # reference, and matching against an authoritative name list avoids the
        # guesswork a keyword heuristic would involve. Augments with no such
        # reference get nothing rather than an invented pairing.
        text = f"{entry.get('name') or ''} {entry.get('description') or ''}"
        if not live:
            # e.g. Bodyguard Training is generic and Kennen's ability adds
            # True Damage. Neither implies a bonus to the namesake trait.
            text = entry["description"].replace("adds True Damage to", "")
        entry["refs"] = {
            "champions": sorted({cid for name, cid in champ_names.items()
                                 if re.search(rf"\b{re.escape(name)}\b", text)}),
            "traits": sorted({tid for name, tid in trait_names.items()
                              if re.search(rf"\b{re.escape(name)}\b", text)}
                             | set(entry.get("traits") or [])),
        }
        out[aug_id] = entry

    # Tiered variants of the same augment ("Exiles I"/"Exiles II",
    # "Heroic Grab Bag"/"+"/"++"). Knowing the Silver you were offered has a
    # Prismatic version is real, useful context the effect text never states.
    families: dict[str, list[str]] = {}
    for aug_id, entry in out.items():
        families.setdefault(_augment_family(entry.get("name") or aug_id), []).append(aug_id)
    for aug_id, entry in out.items():
        fam = families.get(_augment_family(entry.get("name") or aug_id), [])
        entry["variants"] = sorted(a for a in fam if a != aug_id)
    return out


# Base stats worth surfacing, mapped to the same stat keys items use so one
# colour scheme covers both. CDragon also carries critChance/critMultiplier,
# which are identical across nearly the whole roster and so say nothing useful
# in a comparison view.
CHAMPION_STAT_KEYS = {
    "hp": "Health", "damage": "AD", "attackSpeed": "AS",
    "armor": "Armor", "magicResist": "MagicResist", "mana": "Mana",
}


def _ability_effects(variables: list[dict], star: int = 2) -> dict:
    """{name: value} for an ability's variables at one star level.

    CDragon stores each variable as a per-star array indexed from 0, so a
    2-star value is index 2 in practice (index 0 is an unused placeholder in
    Riot's data, index 1 is 1-star). Values that don't go that deep fall back
    to the last entry rather than dropping the variable.
    """
    out = {}
    for v in variables or []:
        name, values = v.get("name"), v.get("value") or []
        if not name or not values:
            continue
        out[name] = values[star] if star < len(values) else values[-1]
    return out


CHAMPION_REFERENCE = Path(__file__).with_name("reference") / "set19.json"


def _complete_champions(roster: dict[str, dict], set_number: int | str | None,
                        patch: str | None) -> dict[str, dict]:
    """Fill gaps by exact champion ID. Only balance values require a patch match."""
    if not roster or str(set_number) != "19":
        return roster
    try:
        reference = json.loads(CHAMPION_REFERENCE.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        log.warning("Champion reference unavailable: %s", exc)
        return roster

    if not isinstance(reference, dict) or str(reference.get("set")) != str(set_number):
        return roster
    rows = reference.get("champions")
    if not isinstance(rows, dict) or rows.keys() != roster.keys():
        return roster

    # Only use a reviewed update with the exact baseline and roster. A later
    # patch needs its own review, even if the set and all IDs are unchanged.
    update = reference.get("base_stat_updates", {}).get(patch) or {}
    changed = update.get("champions", {})
    reviewed = bool(update.get("source") and update.get("from") == reference.get("patch")
                    and isinstance(changed, dict) and changed.keys() <= rows.keys()
                    and all(isinstance(stats, dict) for stats in changed.values()))

    for cid, entry in roster.items():
        row = rows[cid]
        if not isinstance(row, dict):
            continue
        for key in ("traits", "classes", "role", "role_group"):
            if not entry.get(key) and row.get(key) is not None:
                entry[key] = row[key]
        if not patch or (patch != reference.get("patch") and not reviewed):
            continue
        for key in ("starting_mana", "attack_range"):
            if entry.get(key) is None and row.get(key) is not None:
                entry[key] = row[key]
                entry["stats_patch"] = patch
        stats = row.get("stats")
        if not isinstance(stats, dict):
            continue
        if reviewed and cid in changed:
            stats = {**stats, **changed[cid]}
        for key, value in stats.items():
            if entry["stats"].get(key) is None and value is not None:
                entry["stats"][key] = value
                entry["stats_patch"] = patch
    return roster


def build_champion_meta(resolver: NameResolver, set_number: int | str | None = None,
                        patch: str | None = None) -> dict[str, dict]:
    """The live set's playable roster -- name, portrait, cost, role, traits,
    base stats and ability text.

    Scoped to one set on purpose. CDragon's file spans every set ever shipped,
    so an unscoped roster is ~925 entries of mostly retired champions; a player
    browsing "the champions" means the ~63 they can actually be offered.

    Non-playable units (Training Dummy, the various PvE monsters, board props)
    have no traits and are filtered out on that basis -- they carry a cost and
    a role like real champions, so cost alone doesn't separate them.

    Name/portrait come from Data Dragon via the resolver, which already handles
    the case where Data Dragon lags a new set; CDragon's own name is the
    fallback so a champion Data Dragon hasn't published still reads correctly
    rather than as a prettified id.
    """
    try:
        raw = _fetch_cdragon_raw()
    except Exception:
        raw = {}

    live = live_set(raw, set_number)
    if not live:
        champions = _unreal_catalogue(resolver, set_number).get("champions", {})
        out = {
            cid: {"name": c["name"], "icon": resolver.champion_portrait(cid),
                  "cost": c.get("cost"), "traits": [], "stats": {}}
            for cid, c in champions.items() if c.get("name")
        }
        return _complete_champions(out, set_number, patch)

    out = {}
    for c in live.get("champions", []):
        champ_id = c.get("apiName")
        if not champ_id or not c.get("traits"):
            continue

        known_to_ddragon = champ_id in resolver.static.get("champions", {})
        role = c.get("role")
        stats = c.get("stats") or {}
        entry = {
            "name": resolver.champion(champ_id) if known_to_ddragon else c.get("name"),
            "icon": resolver.champion_portrait(champ_id),
            "cost": c.get("cost"),
            "role": role,
            "role_group": _role_group(role),
            "attack_range": stats.get("range"),
            "starting_mana": stats.get("initialMana"),
            "traits": c.get("traits") or [],
            "stats": {
                key: round(stats[src], 2)
                for src, key in CHAMPION_STAT_KEYS.items()
                if stats.get(src) is not None
            },
        }

        ability = c.get("ability") or {}
        if ability.get("name"):
            entry["ability"] = {
                "name": ability["name"],
                "icon": cdragon_asset(ability.get("icon")),
                "description": render_description(
                    ability.get("desc") or "", _ability_effects(ability.get("variables"))),
            }
        out[champ_id] = entry
    return _complete_champions(out, live["number"], patch)


if __name__ == "__main__":
    # Requires network access to ddragon.leagueoflegends.com (no key needed).
    static = load_all()
    r = NameResolver(static)
    print(f"Data Dragon version {static['version']}")
    print(f"  {len(static['augments'])} augments, {len(static['champions'])} champions, "
          f"{len(static['traits'])} traits, {len(static['items'])} items")
    for k in list(static["augments"])[:5]:
        print(f"  {k} -> {r.augment(k)}")
