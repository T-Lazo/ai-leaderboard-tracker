"""Plain-English profile text for each model: facts built by code, prose written by an LLM, checked, cached.

Catch: the LLM never decides anything. It turns a facts object into sentences. Every number and name in the
reply is checked against those facts; a reply that fails gets one retry, then the template text (built from the
same facts) is used instead. This is the pipeline's only catch-and-continue step, and each fallback is logged.
"""

import hashlib
import json
import logging
import re
import time
from decimal import ROUND_HALF_UP, Decimal
from collections.abc import Callable
from typing import Any, NamedTuple, Protocol

import httpx

from .config import Config, Explain
from .rules import ModelResult, ReleaseView
from .store import CachedText, ExplainCache, ExplainRecord, Explanation, FailedFacts

PROMPT_VERSION = 2  # bump when the prompt or the facts change shape, so every model is rewritten
STOP_AFTER_ERRORS = 3  # network errors in a row before this run stops asking (keeps an outage to minutes)
TIME_BUDGET_SECONDS = 8 * 60  # stop asking after this, so a slow provider never runs the update job out of time

log = logging.getLogger(__name__)

Facts = dict[str, Any]

SYSTEM_PROMPT = """You describe AI models for people who don't follow AI. You get facts about one model from the \
LiveBench leaderboard, as JSON. Write 3 or 4 plain sentences (40 to 110 words) telling a first-time reader where \
this model ranks, what it is good at, where it is weaker, and how its cost and speed compare with the model named \
in compared_with.

What the facts mean:
- rank is its overall position out of `of` models; tier and tier_name group similar overall scores.
- tied_with: the model directly above is less than tie_margin_points ahead, which is within LiveBench's margin of \
error, so the two are effectively level.
- field_rank is its position among all models in one category.
- stands_out_most_in is the category where it places highest in the field (a tie goes to the one where it is \
furthest ahead compared with its own other categories); a specialist is named after it. relative_weak_spot is the \
category where it is furthest behind the field compared with its own other categories.
- best_in_field lists categories where it has the top score; joint_with names models with the same score.
- cost_per_task is in US dollars, minutes_per_task in minutes. In compared_with, the first value of each pair is \
this model's and the second is the other model's.

Rules:
- Use only these facts. Every number you write must appear in the facts (rounding is fine). Do not work out new \
numbers such as ratios, percentages or differences.
- Write category names exactly as they appear in the facts, for example "Long Agentic" or "Data Analysis".
- Do not name any model, company or product that is not in the facts.
- Plain, calm language: no hype, no marketing words, no game words (quest, gold, stat, guild, class, season, level), \
no emoji. No headings, lists or bold text; just the sentences."""

RETRY_PROMPT = "That text failed these checks:\n{problems}\nRewrite it so it passes them, following all the rules."

NUMBER = re.compile(r"\d+(?:\.\d+)?")
LETTER = re.compile(r"[A-Za-z]")
LIST_OR_BOLD = re.compile(r"\*\*|^\s*(?:[-*•]|\d+\.)\s", re.MULTILINE)
EDGE_PUNCTUATION = "\"'‘’“”()[],.;:!?$#"


# --- facts ---------------------------------------------------------------------------------------


def build_facts(view: ReleaseView, model_id: str, tie_line: float) -> Facts:
    """The only information the LLM sees about a model; every value is computed by the ranking rules."""
    models = view.models
    by_id = {m.id: m for m in models}
    m = by_id[model_id]
    facts: Facts = {
        "model": m.id,
        "family": m.family,
        "rank": m.rank,
        "of": len(models),
        "tier": m.tier,
        "tier_name": m.tier_name,
        "overall": round(m.overall, 1),
        "type": m.model_type,
    }
    if m.tied and m.rank > 1:
        facts["tied_with"] = models[m.rank - 2].id
        facts["tie_margin_points"] = tie_line
    if m.cost_per_task is not None:
        facts["price"] = m.price_label
        facts["cost_per_task"] = round(m.cost_per_task, 2)
    if m.minutes_per_task is not None:
        facts["speed"] = m.speed_label
        facts["minutes_per_task"] = m.minutes_per_task

    best = []
    for category in (c.name for c in view.categories):
        if m.field_ranks.get(category) != 1:
            continue
        entry: dict[str, Any] = {"category": category, "score": _score(m, category)}
        if category in m.joint_field_ranks:
            entry["joint_with"] = [o.id for o in models if o.id != m.id and o.scores.get(category) == m.scores[category]]
        best.append(entry)
    if best:
        facts["best_in_field"] = best
    facts["stands_out_most_in"] = _category_fact(m, m.best_category)
    facts["relative_weak_spot"] = _category_fact(m, m.weakest_category)

    if len(models) > 1:
        neighbour = models[1] if m.rank == 1 else models[m.rank - 2]  # the model above, or #2 for the leader
        compared: dict[str, Any] = {"model": neighbour.id, "rank": neighbour.rank}
        if m.cost_per_task is not None and neighbour.cost_per_task is not None:
            compared["cost_per_task"] = [round(m.cost_per_task, 2), round(neighbour.cost_per_task, 2)]
        if m.minutes_per_task is not None and neighbour.minutes_per_task is not None:
            compared["minutes_per_task"] = [m.minutes_per_task, neighbour.minutes_per_task]
        facts["compared_with"] = compared

    if m.is_new:
        facts["new_this_release"] = True
    elif m.previous_rank is not None:
        facts["previous_rank"] = m.previous_rank
    return facts


def _score(m: ModelResult, category: str) -> float | None:
    value = m.scores.get(category)
    return round(value, 1) if value is not None else None


def _category_fact(m: ModelResult, category: str) -> dict[str, Any]:
    return {"category": category, "score": _score(m, category), "field_rank": m.field_ranks.get(category)}


# --- template text -------------------------------------------------------------------------------


def template_text(facts: Facts) -> str:
    """Plain sentences from the facts alone: the fallback whenever the LLM's text can't be used."""
    of = facts["of"]
    lead = (
        f"{facts['model']} is #{facts['rank']} of {of} on LiveBench, in tier {facts['tier']} ({facts['tier_name']}), "
        f"with an overall score of {facts['overall']}"
    )
    if "tied_with" in facts:
        lead += f", within the margin of error of {facts['tied_with']} above it"
    sentences = [lead + "."]

    stand = facts["stands_out_most_in"]
    kind = facts["type"]
    if kind == "All-rounder":
        sentences.append(
            f"It is an all-rounder: no category lags far behind its others, and its best place in the field is in "
            f"{stand['category']}, at #{stand['field_rank']}."
        )
    elif kind == "Entry-level":
        sentences.append(
            f"It is an entry-level model that trails most of the field; its best showing against the others is in "
            f"{stand['category']}, where it is #{stand['field_rank']}."
        )
    else:
        sentences.append(
            f"It is a {kind.lower()}: {stand['category']} is where it places highest in the field, "
            f"at #{stand['field_rank']} of {of}."
        )

    best = facts.get("best_in_field", [])
    outright = [b["category"] for b in best if "joint_with" not in b]
    shared = [b["category"] for b in best if "joint_with" in b]
    if outright or shared:
        parts = []
        if outright:
            parts.append(f"has the top score of every model in {_join(outright)}")
        if shared:
            parts.append(f"shares the top score in {_join(shared)}")
        sentences.append(f"It {' and '.join(parts)}.")

    weak = facts["relative_weak_spot"]
    sentences.append(
        f"Its relative weak spot is {weak['category']}, where it scores {weak['score']} and is #{weak['field_rank']}."
    )

    compared = facts.get("compared_with")
    if compared:
        cost = compared.get("cost_per_task")
        minutes = compared.get("minutes_per_task")
        bits = []
        if cost:
            bits.append(f"costs ${cost[0]:.2f} a task against ${cost[1]:.2f}")
        if minutes:
            bits.append(f"takes {minutes[0]} minutes a task against {minutes[1]}")
        if bits:
            sentences.append(f"Next to #{compared['rank']} {compared['model']}, it {' and '.join(bits)}.")

    if facts.get("new_this_release"):
        sentences.append("It is new in this release.")
    elif "previous_rank" in facts and facts["previous_rank"] != facts["rank"]:
        sentences.append(f"It was #{facts['previous_rank']} in the previous release.")
    return " ".join(sentences)


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


# --- checks --------------------------------------------------------------------------------------


def check(text: str, facts: Facts, settings: Explain, family_names: list[str]) -> list[str]:
    """Every reason this text can't be published; empty means it passes."""
    problems: list[str] = []
    words = len(text.split())
    if not settings.min_words <= words <= settings.max_words:
        problems.append(f"it is {words} words; it must be {settings.min_words} to {settings.max_words}")
    if LIST_OR_BOLD.search(text) or "\n#" in text:
        problems.append("it uses a list, heading or bold text; write plain sentences only")

    for word in settings.banned_words:
        if re.search(rf"(?<![\w-]){re.escape(word)}(?![\w-])", text, re.IGNORECASE):
            problems.append(f'it uses the word "{word}"')

    facts_text = json.dumps(facts).lower()
    for name in sorted(set(settings.known_names + family_names)):
        if re.search(rf"\b{re.escape(name)}\b", text) and name.lower() not in facts_text:
            problems.append(f"it names {name}, which is not in the facts")

    ids = _model_ids(facts)
    allowed = _numbers(facts)
    for raw in text.split():
        token = raw.strip(EDGE_PUNCTUATION)
        token = re.sub(r"['’]s$", "", token).strip(EDGE_PUNCTUATION)
        if not token or token in ids:
            continue
        if token[0].isalpha() and NUMBER.search(token):  # looks like a model id; "17th" and "100-minute" don't
            problems.append(f'it names "{token}", which is not a model in the facts')
            continue
        for number in NUMBER.findall(token):
            if not _number_allowed(number, allowed):
                problems.append(f"it uses the number {number}, which is not in the facts")
    return list(dict.fromkeys(problems))


def exact_ids(text: str, facts: Facts) -> str:
    """Writes model ids exactly as in the facts, e.g. "Gemini-4-neon" at the start of a sentence."""
    for model_id in sorted(_model_ids(facts), key=len, reverse=True):
        text = re.sub(rf"(?<![\w.-]){re.escape(model_id)}(?![\w-]|\.\w)", model_id, text, flags=re.IGNORECASE)
    return text


def _model_ids(facts: Facts) -> set[str]:
    ids = {facts["model"]}
    if "tied_with" in facts:
        ids.add(facts["tied_with"])
    if "compared_with" in facts:
        ids.add(facts["compared_with"]["model"])
    for best in facts.get("best_in_field", []):
        ids.update(best.get("joint_with", []))
    return ids


def _numbers(node: Any) -> list[Decimal]:
    if isinstance(node, bool):
        return []
    if isinstance(node, (int, float)):
        return [Decimal(str(node))]
    if isinstance(node, dict):
        return [n for value in node.values() for n in _numbers(value)]
    if isinstance(node, list):
        return [n for value in node for n in _numbers(value)]
    return []


def _number_allowed(text: str, allowed: list[Decimal]) -> bool:
    """True if the number equals a fact rounded to the same number of decimal places."""
    places = len(text.split(".")[1]) if "." in text else 0
    step = Decimal(1).scaleb(-places)
    value = Decimal(text)
    return any(fact.quantize(step, rounding=ROUND_HALF_UP) == value for fact in allowed)


# --- the LLM -------------------------------------------------------------------------------------


class WriteFailed(Exception):
    """The LLM couldn't be asked or gave no usable reply (network, HTTP error, empty or malformed answer)."""


class Writer(Protocol):
    name: str

    def write(self, messages: list[dict[str, str]]) -> str: ...


class ChatWriter:
    """Any OpenAI-compatible chat completions API (DeepSeek by default)."""

    def __init__(self, client: httpx.Client, settings: Explain, api_key: str) -> None:
        self.client = client
        self.settings = settings
        self.api_key = api_key
        self.name = settings.model

    def write(self, messages: list[dict[str, str]]) -> str:
        try:
            response = self.client.post(
                f"{self.settings.base_url.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": self.settings.model, "messages": messages, "temperature": 0.4, "max_tokens": self.settings.max_output_tokens},
                timeout=self.settings.timeout_seconds,
            )
        except httpx.HTTPError as error:
            raise WriteFailed(f"request failed ({type(error).__name__})") from None  # never echo headers
        if response.status_code != 200:
            raise WriteFailed(f"HTTP {response.status_code}")
        try:
            choice = response.json()["choices"][0]
            content = choice["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError):
            raise WriteFailed("unexpected response shape") from None
        if not isinstance(content, str) or not content.strip():
            raise WriteFailed(f"empty reply (finish_reason {choice.get('finish_reason')})")
        return " ".join(content.split())


# --- one release ---------------------------------------------------------------------------------


def cache_key(facts: Facts, writer_model: str) -> str:
    payload = json.dumps(facts, sort_keys=True, separators=(",", ":")) + f"|prompt {PROMPT_VERSION}|{writer_model}"
    return hashlib.sha256(payload.encode()).hexdigest()


def explain_view(
    view: ReleaseView,
    config: Config,
    writer: Writer | None,
    cache: ExplainCache,
    clock: Callable[[], float] = time.monotonic,
) -> tuple[dict[str, Explanation], ExplainRecord, ExplainCache]:
    """Text for every model in the release. Returns the texts, a record for the manifest, and the new cache
    (only entries for this release's facts are kept, so the cache never grows past one release)."""
    settings = config.explain
    family_names = sorted({f.name for f in config.families})
    texts: dict[str, Explanation] = {}
    sources: dict[str, Any] = {}
    retried: dict[str, str] = {}
    warnings: list[str] = []
    kept = ExplainCache()
    calls = 0
    errors_in_a_row = 0
    deadline = clock() + TIME_BUDGET_SECONDS
    if writer is None:
        warnings.append(f"no API key in {settings.api_key_env}: models without stored text use the template")

    for model in view.models:
        facts = build_facts(view, model.id, config.tie_line)
        key = cache_key(facts, settings.model)
        if cached := cache.texts.get(key):
            kept.texts[key] = cached
            texts[model.id] = Explanation(text=cached.text, source="llm", writer=cached.writer, prompt_version=PROMPT_VERSION)
            sources[model.id] = "cache"
            continue

        failed = cache.failures.get(key)
        reason: str | None = None
        if writer is None:
            pass
        elif failed and failed.attempts >= settings.max_failed_attempts:
            reason = f"gave up after {failed.attempts} failed runs: {failed.reason}"
        elif calls + 2 > settings.max_calls_per_run:
            reason = f"reached this run's limit of {settings.max_calls_per_run} calls; trying again next run"
        elif clock() > deadline:
            reason = f"used this run's {TIME_BUDGET_SECONDS // 60} minutes; trying again next run"
        elif errors_in_a_row >= STOP_AFTER_ERRORS:
            reason = f"{settings.provider} failed {errors_in_a_row} times in a row; trying again next run"
        else:
            answer = _ask(writer, facts, settings, family_names)
            calls += answer.calls
            errors_in_a_row = errors_in_a_row + 1 if answer.error else 0
            if answer.first_problems:
                retried[model.id] = answer.first_problems
            if answer.text is not None:
                kept.texts[key] = CachedText(text=answer.text, writer=writer.name, prompt_version=PROMPT_VERSION)
                texts[model.id] = Explanation(
                    text=answer.text, source="llm", writer=writer.name, prompt_version=PROMPT_VERSION
                )
                sources[model.id] = "llm"
                continue
            reason = answer.error or answer.problem
            if answer.problem:  # only bad text counts against these facts; a network error says nothing about them
                failed = FailedFacts(attempts=(failed.attempts if failed else 0) + 1, reason=answer.problem)
        if failed:
            kept.failures[key] = failed
        texts[model.id] = Explanation(text=template_text(facts), source="template", writer=None, prompt_version=PROMPT_VERSION)
        sources[model.id] = "template"
        if reason:
            log.warning("plain-English text for %s: using the template (%s)", model.id, reason)
            warnings.append(f"{model.id}: template text ({reason})")

    record = ExplainRecord(
        provider=settings.provider,
        writer=settings.model,
        prompt_version=PROMPT_VERSION,
        sources=sources,
        calls=calls,
        retried=retried,
        warnings=warnings,
    )
    return texts, record, kept


class _Answer(NamedTuple):
    text: str | None
    calls: int
    problem: str | None = None  # the text failed the checks, even after the retry
    error: str | None = None  # the LLM couldn't be reached or gave no reply
    first_problems: str | None = None  # why the first text was rejected, when there was a retry


def _ask(writer: Writer, facts: Facts, settings: Explain, family_names: list[str]) -> _Answer:
    """One retry when the text fails the checks, telling the LLM why; none for network errors."""
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": json.dumps(facts, indent=1)},
    ]
    problems: list[str] = []
    first: str | None = None
    for attempt in (1, 2):
        try:
            text = writer.write(messages)
        except WriteFailed as failure:
            return _Answer(None, attempt, error=str(failure), first_problems=first)
        text = exact_ids(text, facts)
        problems = check(text, facts, settings, family_names)
        if not problems:
            return _Answer(text, attempt, first_problems=first)
        first = first or "; ".join(problems)
        messages += [
            {"role": "assistant", "content": text},
            {"role": "user", "content": RETRY_PROMPT.format(problems="\n".join(f"- {p}" for p in problems))},
        ]
    return _Answer(None, 2, problem="failed the checks twice: " + "; ".join(problems), first_problems=first)
