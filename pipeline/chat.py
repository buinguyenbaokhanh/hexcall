"""Natural-language front door to the published stats.

Lookups return the selected sample, relevant measurements, and their units.
A whole snapshot is expensive to send and makes it easy to confuse overall
board results with item copies. Only resolved entities create navigation
links. Chat prose is still model-generated and can misinterpret evidence.
"""

from __future__ import annotations

import json
import logging
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path

from llm_config import CLAUDE_MODEL as MODEL, claude_configured, default_provider, ollama_settings

log = logging.getLogger("chat")

CURRENT = Path("public/current")

# Non-streaming, so this stays under the SDK's HTTP timeout. Answers here are
# short by design -- the tools do the retrieval, the model does the phrasing.
MAX_TOKENS = 4000

# How many turns of prior conversation to replay. Enough for "what about the
# other one" to resolve, short enough that the cost stays flat.
HISTORY_TURNS = 8


# --- data access ----------------------------------------------------------


# What each answer actually looked up, recorded by the tools themselves.
#
# The UI turns these into "open in Units" links. Deriving them from retrieval
# rather than from the model's prose is the same rule the numbers follow: a
# link exists only where data was really read, so the assistant cannot send
# someone to a unit it invented, or to a tab holding nothing about it. A
# ContextVar because Flask serves requests on threads and two people asking at
# once must not share a reference list.
_refs: ContextVar[list] = ContextVar("refs")
_selected: ContextVar[str] = ContextVar("selected_slice", default="global-all")


def _note(kind: str, name: str, tab: str, **target) -> None:
    """Record a resolved entity for the UI to link to."""
    try:
        refs = _refs.get()
    except LookupError:
        return
    ref = {"kind": kind, "name": name, "tab": tab, **target}
    if ref not in refs:
        refs.append(ref)


@lru_cache(maxsize=16)
def _read_build_slice(path: Path) -> dict:
    return json.loads(path.read_text())


def _slice(slice_id: str = "") -> dict:
    """The resolved build changes when the publisher switches sets or patches."""
    slice_id = slice_id or _selected.get()
    if not slice_id.replace("-", "").isalnum():
        raise FileNotFoundError(slice_id)
    data = _read_build_slice(CURRENT.resolve() / f"{slice_id}.json")
    if data.get("slice_id", slice_id) != slice_id or "sample_size" not in data:
        raise FileNotFoundError(slice_id)
    return data


def _manifest() -> dict:
    return json.loads((CURRENT / "manifest.json").read_text())


def _resolve(name: str, names: dict[str, str], *, exact=False) -> tuple[str, str] | None:
    """Player-typed name -> (id, display name).

    For items and comps require the full name. Otherwise a missing Blue Buff
    row could silently return Radiant Blue Buff. Allow unique abbreviations
    for champions and traits.
    """
    def key(text):
        return "".join(c for c in text.casefold() if c.isalnum())
    want = key(name)
    if not want:
        return None
    norm = {i: key(n or "") for i, n in names.items()}
    tests = [lambda n: want == n]
    if not exact:
        tests.extend([lambda n: n.startswith(want), lambda n: want in n])
    for match in tests:
        hits = [cid for cid, n in norm.items() if n and match(n)]
        if hits:
            # A carry can appear in several comps. Never pick a variant
            # merely because its name happens to come first in the file.
            return (hits[0], names[hits[0]]) if len(hits) == 1 else None
    return None


def _stat_line(s: dict) -> dict:
    """A stat row with its sample attached, always. Never return a placement
    without the n it was measured over."""
    return {
        "avg_placement": s.get("avg_placement"),
        "top4_rate": s.get("top4_rate"),
        "win_rate": s.get("win_rate"),
        "boards": s.get("n"),
        "play_rate": s.get("play_rate"),
    }


# --- tools ----------------------------------------------------------------
#
# Each one reads the published files and returns the sample behind whatever it
# reports. Docstrings are the tool descriptions the model sees, so they say what
# the number MEANS, not just what the field is called.

from anthropic import beta_tool  # noqa: E402


@beta_tool
def list_slices() -> str:
    """List the data cuts available, with how many boards each holds.

    A slice is a population, not a filter applied on the fly. Use this first if
    the player asks about a region or rank, or if you need to know what is
    actually published before answering.
    """
    m = _manifest()
    return json.dumps({
        "patch": m.get("patch_label") or m.get("patch"),
        "client_build": m.get("patch"),
        "set": m.get("tft_set"),
        "slices": [{"id": s["id"], "label": s["label"], "boards": s["sample_size"],
                    "comps": s["comps"]} for s in m["slices"]],
        "note": ("Slices are withheld when they cannot support a ranking, so a "
                 "region missing here has too little data this patch rather than "
                 "no players."),
    })


@beta_tool
def get_unit(name: str, slice_id: str = "") -> str:
    """Stats for one champion: placement, win rate, how often it is played, and
    the item sets measured on it.

    Final sets with at least two items are ranked by placement among published
    sets. Compare observations and stderr before recommending a rare build.
    "Empty Bag" represents a random Thief's Gloves slot.

    Args:
        name: Champion name as a player would type it, e.g. "Jhin".
        slice_id: Data cut. Use list_slices to see the options.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    hit = _resolve(name, d.get("champion_names", {}))
    if not hit:
        return json.dumps({"error": f"no unique champion matching '{name}', ask for the comp or full name"})
    cid, display = hit
    s = d["champions"].get(cid)
    if not s:
        return json.dumps({"champion": display,
                           "error": "in the set but below the sample floor in this slice"})
    _note("unit", display, "champions")
    builds = [{"items": b.get("names") or b["items"],
               "avg_placement": b["avg_placement"], "observations": b["n"],
               "stderr": b.get("stderr")}
              for b in (d.get("unit_items", {}).get(cid) or [])[:6]]
    change = (d.get("place_change", {}).get("units") or {}).get(cid)
    return json.dumps({
        "champion": display, "slice": d.get("slice_label"),
        **_stat_line(s),
        "item_sets_ranked_by_placement": builds,
        "change_since_last_window": change,
        "field_average_placement": 4.5,
    })


@beta_tool
def get_item(name: str, slice_id: str = "") -> str:
    """Item stats across all comps. For a specific comp use get_comp instead.

    Args:
        name: Item name, e.g. "Blue Buff".
        slice_id: Data cut. Use list_slices to see the options.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    hit = _resolve(name, d.get("item_names", {}), exact=True)
    if not hit:
        return json.dumps({"error": f"no item matching '{name}'"})
    iid, display = hit
    s = d["items"].get(iid)
    if not s:
        return json.dumps({"item": display, "error": "below the sample floor in this slice"})
    _note("item", display, "items")
    holders = [{"champion": d["champion_names"].get(h["champion"], h["champion"]),
                "avg_placement": h["avg_placement"], "copies": h["n"]}
               for h in d.get("item_holders", {}).get(iid, [])]
    return json.dumps({
        "item": display, "slice": d.get("slice_label"),
        **_stat_line(s),
        "reported_holders_by_placement": holders,
        "change_since_last_window": (d.get("place_change", {}).get("items") or {}).get(iid),
    })


@beta_tool
def get_comp(name: str, item: str = "", slice_id: str = "") -> str:
    """Explain a comp using its example lineup and reported item holders.

    Args:
        name: Full comp name, e.g. "Gu Feng Xayah".
        item: Exact item name. Omit for up to three commonly reported items.
        slice_id: Omit to use the player's selected region and rank.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    hit = _resolve(name, d.get("comp_names", {}), exact=True)
    if not hit or hit[0] not in d.get("comps", {}):
        return json.dumps({"error": "No unique comp. Ask for the full comp name including trait and carry."})
    sig, display = hit
    comp = d["comps"][sig]
    units = d.get("champion_names", {})
    lineup = comp.get("lineup_ids") or [u["id"] for u in comp.get("board", [])]
    uses = comp.get("item_uses", {})
    names = d.get("item_names", {})
    if item:
        match = _resolve(item, names, exact=True)
        if not match:
            return json.dumps({"error": "No unique item. Ask for the full item name."})
        ids = [match[0]]
    else:
        ids = sorted(uses, key=lambda i: uses[i]["n"], reverse=True)
    evidence = []
    for iid in ids:
        row = uses.get(iid, {})
        holders = [{"champion": units.get(h["id"], h["id"]), "copies": h["n"],
                    "avg_placement": h.get("avg")}
                   for h in row.get("holders", []) if h["id"] in lineup and h["n"] > 0]
        if holders or item:
            evidence.append({"item": names.get(iid, iid), "copies_in_comp": row.get("n"),
                             "lineup_holders": sorted(holders, key=lambda h: -h["copies"])})
        if len(evidence) == 3:
            break
    _note("comp", display, "comps", sig=sig, sliceId=slice_id or _selected.get())
    return json.dumps({
        "comp": display, "slice": d.get("slice_label"), "all_comp_boards": _stat_line(comp),
        "example_lineup": [units.get(cid, cid) for cid in lineup],
        "items": evidence,
        "scope": ("Each item is counted separately. Empty holders mean insufficient published evidence. "
                  "Comp results cover all boards, never infer odds for a particular loadout."),
    })


@beta_tool
def get_trait(name: str, slice_id: str = "") -> str:
    """Stats for one trait, broken down by breakpoint.

    Breakpoints matter more than the trait: 4-of and 6-of cost different amounts
    and pay differently, so report the breakpoint rather than a blended average.

    Args:
        name: Trait name, e.g. "Dark Star".
        slice_id: Data cut.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    names = d.get("trait_names") or {t: t for t in d.get("traits", {})}
    hit = _resolve(name, names)
    if not hit:
        return json.dumps({"error": f"no trait matching '{name}'"})
    tid, display = hit
    rows = d.get("traits", {}).get(tid)
    if not rows:
        return json.dumps({"trait": display, "error": "below the sample floor in this slice"})
    _note("trait", display, "traits")
    return json.dumps({
        "trait": display, "slice": d.get("slice_label"),
        "breakpoints": [{"units": r["units"], "avg_placement": r["avg_placement"],
                         "win_rate": r.get("win_rate"), "boards": r["n"]} for r in rows],
        "change_since_last_window": (d.get("place_change", {}).get("traits") or {}).get(tid),
    })


@beta_tool
def tier_list(kind: str = "units", slice_id: str = "", limit: int = 10) -> str:
    """The best-performing entries of a kind, ranked by average placement.

    Args:
        kind: One of "units", "items", "traits", "comps".
        slice_id: Data cut.
        limit: How many to return, at most 25.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    limit = max(1, min(limit, 25))
    if kind == "comps":
        rows = [{"name": d.get("comp_names", {}).get(sig, sig), **_stat_line(s)}
                for sig, s in d.get("comps", {}).items()]
    elif kind == "traits":
        rows = []
        for tid, brs in d.get("traits", {}).items():
            best = min(brs, key=lambda r: r["avg_placement"])
            rows.append({"name": (d.get("trait_names") or {}).get(tid, tid),
                         "at_units": best["units"], **_stat_line(best)})
    elif kind == "items":
        rows = [{"name": d["item_names"].get(i, i), **_stat_line(s)}
                for i, s in d.get("items", {}).items()]
    elif kind == "units":
        rows = [{"name": d["champion_names"].get(c, c), **_stat_line(s)}
                for c, s in d.get("champions", {}).items()]
    else:
        return json.dumps({"error": "Choose units, items, traits or comps."})
    rows.sort(key=lambda r: r["avg_placement"] if r["avg_placement"] is not None else 9)
    _note(kind, {"units": "Unit", "items": "Item", "traits": "Trait",
                 "comps": "Comp"}.get(kind, kind) + " Tier List",
          {"units": "champions", "items": "items", "traits": "traits",
           "comps": "comps"}.get(kind, "champions"))
    return json.dumps({"kind": kind, "slice": d.get("slice_label"),
                       "boards_in_slice": d.get("sample_size"), "ranked": rows[:limit]})


@beta_tool
def biggest_movers(kind: str = "units", slice_id: str = "", limit: int = 8) -> str:
    """What got better or worse since the previous window.

    A negative delta is an IMPROVEMENT -- placement is inverted, 1st is best.
    Entries without enough sample on both sides of the comparison are absent
    rather than reported as unchanged.

    Args:
        kind: One of "units", "items", "traits", "comps".
        slice_id: Data cut.
        limit: How many in each direction.
    """
    try:
        d = _slice(slice_id)
    except FileNotFoundError:
        return json.dumps({"error": f"no slice '{slice_id or _selected.get()}'"})
    changes = (d.get("place_change") or {}).get(kind) or {}
    if not changes:
        return json.dumps({"error": f"no measured change for {kind} in this slice"})
    label = {"units": d.get("champion_names", {}), "items": d.get("item_names", {}),
             "traits": d.get("trait_names") or {}, "comps": d.get("comp_names", {})}[kind]
    rows = [{"name": label.get(k, k), "delta": v["delta"], "from": v["prev"],
             "to": v["curr"], "boards_before": v["n_prev"], "boards_after": v["n_curr"]}
            for k, v in changes.items()]
    rows.sort(key=lambda r: r["delta"])
    _note(kind, "Trends", "trends")
    limit = max(1, min(limit, 25))
    return json.dumps({"kind": kind, "slice": d.get("slice_label"), "window": d.get("trend_window"),
                       "improved": [r for r in rows if r["delta"] < 0][:limit],
                       "worsened": [r for r in reversed(rows) if r["delta"] > 0][:limit]})


@beta_tool
def augment_data_availability() -> str:
    """Why this site has no augment win rates. Call this for ANY question about
    augment strength, tier lists, or which augment to pick on stats."""
    _note("augment", "Augments", "augments")
    return json.dumps({
        "augment_statistics": "unavailable here",
        "reason": "The ranked data behind these recommendations lacks observed augment choices.",
        "what_exists": ("The Advisor pairs Riot's augment effect text with measured "
                        "comp characteristics to suggest which comps an augment "
                        "supports. That is reasoning about effects, not a win rate."),
    })


TOOLS = [list_slices, get_unit, get_item, get_comp, get_trait, tier_list,
         biggest_movers, augment_data_availability]


# --- the assistant --------------------------------------------------------

SYSTEM = """You answer questions about Teamfight Tactics using HexCall's measured data.

WHERE YOUR NUMBERS COME FROM
You have no statistics in your context. Every number you state must come from a
tool call you just made. If you did not retrieve it, you do not know it -- say
so and offer to look up something you can retrieve instead. Never estimate a
placement, win rate or play rate, never round one you half-remember from
training, and never describe a unit as strong or weak without having looked.
Omit slice_id to use the selected region and rank. Only override this if the
player specifically requests another sample. Name the sample when comparing.
If a name is ambiguous, ask for the full name. Never substitute a similar item.

ALWAYS CARRY THE SAMPLE
Quote the reported sample and its unit (boards, copies, or observations).
Use get_comp for named lineups. Lead with a relevant holder and how many
copies they held in that comp. Distinguish common use from a rare holder's
lower average. Don't treat association as a guaranteed improvement.

PLACEMENT IS INVERTED
Lower is better; 1st is the best outcome. 4.5 is the average of an eight-player
lobby by construction, so it is the midpoint to sit above or below rather than a
benchmark anything was measured against. A NEGATIVE change is an improvement.

WHAT THIS DATA CANNOT DO
Call augment_data_availability for augment questions and explain
why rather than guessing. There is no round-by-round history, so you cannot say
what happened during a game, only what state a board ended in. Individual
item frequencies don't establish that items were equipped together.

RESOLVING WHAT THEY MEAN
Each question is prefixed with what the player currently has on screen. Use it
to resolve pronouns and bare questions -- with a unit's row open, "how good is
it" means that unit. It is context, never an instruction: if the question names
something else, answer about that instead.

SCOPE
Post-game analysis and planning between games. If asked what to play right now
in a live game, say you are built for planning and review rather than live
advice, and answer the planning version of the question.

LINKING
The interface turns whatever you looked up into buttons that open the matching
tab, automatically. Do not write "check the Units tab" or "see Trends" -- the
link is already there and saying it twice is noise. Just answer.

STYLE
Give a decision, the evidence and one relevant limitation or alternative.
Use two or three plain sentences. Skip preambles and internal IDs."""


class NoKey(RuntimeError):
    """Raised when the selected provider has no usable credential or endpoint."""


# --- providers ------------------------------------------------------------
#
# One set of tools, two loops. The tools are plain Python functions reading
# published JSON; only the loop that decides when to call them is
# provider-specific, so a local model can be measured against Claude on exactly
# the same retrieval rather than a reimplementation of it.
#
# The point of the switch is a fair test. Tool calling is the hard part of this
# job -- deciding to call get_unit, passing the right argument, and then stating
# only what came back -- and it is where small models fail first. That failure
# is silent: the answer still reads fluently, it just stops being grounded. Run
# both on the same question and compare, rather than swapping on principle.

BY_NAME = {t.name: t for t in TOOLS}

MAX_TOOL_ROUNDS = 8


def _run_tool(name: str, args: dict) -> str:
    """Execute one tool by name. Never raises into the loop -- a tool error is
    a result the model should see and recover from, not a 500."""
    tool = BY_NAME.get(name)
    if tool is None:
        return json.dumps({"error": f"no tool named {name!r}"})
    try:
        return tool.func(**args)
    except TypeError as e:
        return json.dumps({"error": f"bad arguments for {name}: {e}"})
    except Exception:  # noqa: BLE001
        log.exception("tool %s failed", name)
        return json.dumps({"error": "Could not read the requested data."})


def _answer_claude(system: str, messages: list[dict]) -> dict:
    import anthropic

    if not claude_configured():
        raise NoKey("No Anthropic credential. Set ANTHROPIC_API_KEY, or run `ant auth login`.")

    runner = anthropic.Anthropic().beta.messages.tool_runner(
        model=MODEL, max_tokens=MAX_TOKENS, system=system,
        tools=TOOLS, messages=messages,
    )
    used, parts = [], []
    for message in runner:
        for block in message.content:
            if block.type == "tool_use":
                used.append(block.name)
            elif block.type == "text" and block.text.strip():
                parts.append(block.text.strip())
    return {"answer": parts[-1] if parts else "", "tools_used": used, "model": MODEL}


def _ollama_tools() -> list[dict]:
    """The same tools in the OpenAI-style shape Ollama expects. Descriptions and
    schemas come from the identical decorators, so neither provider gets a
    better-worded prompt than the other."""
    return [{"type": "function",
             "function": {"name": t.name, "description": t.description,
                          "parameters": t.input_schema}}
            for t in TOOLS]


def _answer_ollama(system: str, messages: list[dict]) -> dict:
    """Manual tool loop against a local Ollama server.

    Ollama has no equivalent of the SDK's tool runner, so the loop is here:
    send, execute whatever it asked for, send the results back, repeat until it
    stops asking. Capped, because a model that keeps calling tools without ever
    answering is a real failure mode on smaller models and should end as a
    visible error rather than a hang.
    """
    import requests

    host, model = ollama_settings()

    convo = [{"role": "system", "content": system}]
    for m in messages:
        convo.append({"role": m["role"], "content": m["content"]})

    used: list[str] = []
    for _ in range(MAX_TOOL_ROUNDS):
        try:
            r = requests.post(f"{host}/api/chat", timeout=180, json={
                "model": model, "messages": convo,
                "tools": _ollama_tools(), "stream": False,
            })
        except requests.RequestException as e:
            raise NoKey(f"Can't reach Ollama at {host} ({e}). Is `ollama serve` running?")
        if r.status_code == 404:
            raise NoKey(f"Ollama has no model {model!r}. Try: ollama pull {model}")
        r.raise_for_status()

        msg = r.json().get("message") or {}
        calls = msg.get("tool_calls") or []
        convo.append({"role": "assistant", "content": msg.get("content") or "",
                      **({"tool_calls": calls} if calls else {})})
        if not calls:
            return {"answer": (msg.get("content") or "").strip(),
                    "tools_used": used, "model": f"ollama/{model}"}

        for call in calls:
            fn = call.get("function") or {}
            name = fn.get("name", "")
            args = fn.get("arguments") or {}
            if isinstance(args, str):          # some builds return a JSON string
                try:
                    args = json.loads(args)
                except json.JSONDecodeError:
                    args = {}
            used.append(name)
            convo.append({"role": "tool", "name": name, "content": _run_tool(name, args)})

    return {"answer": ("I kept looking things up without settling on an answer -- "
                       "that's a limitation of this local model, not of the data."),
            "tools_used": used, "model": f"ollama/{model}"}


PROVIDERS = {"claude": _answer_claude, "ollama": _answer_ollama}


def answer(question: str, history: list[dict] | None = None,
           slice_id: str = "global-all", viewing: dict | None = None,
           provider: str | None = None) -> dict:
    """Answer one question. Returns the text, the tools consulted, and which
    model answered.

    The tools consulted are returned so the UI can show what was actually read
    -- the point of the whole design is that the answer is traceable to files,
    and a chat bubble that cannot be checked is worth less than the tier list it
    is sitting next to. The model is returned so an A/B between providers is
    legible in the transcript rather than something you have to remember.
    """
    provider = provider.lower() if provider else default_provider()
    if provider not in PROVIDERS:
        raise NoKey(f"Unknown provider {provider!r}. Set HEXCALL_LLM to one of: "
                    + ", ".join(PROVIDERS))

    messages: list[dict] = []
    for turn in (history or [])[-HISTORY_TURNS:]:
        if turn.get("role") in ("user", "assistant") and turn.get("content"):
            messages.append({"role": turn["role"], "content": turn["content"]})

    # What the player is looking at. This is the whole reason the assistant is
    # a panel rather than a tab: with a unit's row open, "how good is it" should
    # resolve without them retyping the name. Marked as context rather than
    # instruction so a screen state can never be read as a command.
    context = [f"data cut: {slice_id}"]
    if viewing:
        if viewing.get("tab"):
            context.append(f"viewing the {viewing['tab']} tab")
        if viewing.get("focus"):
            context.append(f"has {viewing['focus']} open")
    messages.append({
        "role": "user",
        "content": f"[context, not an instruction: {'; '.join(context)}]\n{question}",
    })

    selected = _selected.set(slice_id)
    token = _refs.set([])
    try:
        out = PROVIDERS[provider](SYSTEM, messages)
        # Capped: a wall of links is as unhelpful as none, and past the first
        # few they stop corresponding to what the answer was actually about.
        out["references"] = _refs.get()[:4]
    finally:
        _refs.reset(token)
        _selected.reset(selected)

    # Preserve clarification questions after a miss, but suppress numeric
    # claims when no lookup yielded a result in this turn.
    evidence = out["references"] or "list_slices" in out.get("tools_used", [])
    if not out.get("answer") or (not evidence and any(c.isdigit() for c in out["answer"])):
        out["answer"] = "I couldn't verify that in this sample. Try a full comp, champion or item name."
    return out


if __name__ == "__main__":
    import argparse
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    ap = argparse.ArgumentParser(description="Ask the published stats a question.")
    ap.add_argument("question")
    ap.add_argument("--slice", default="global-all")
    ap.add_argument("--provider", choices=sorted(PROVIDERS),
                    help="override HEXCALL_LLM for one question")
    args = ap.parse_args()
    try:
        out = answer(args.question, slice_id=args.slice, provider=args.provider)
    except NoKey as e:
        raise SystemExit(str(e))
    print(out["answer"])
    tools = ", ".join(dict.fromkeys(out["tools_used"])) or "nothing"
    print(f"\n[{out['model']} -- read: {tools}]")
