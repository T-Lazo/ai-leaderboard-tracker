"""Plain-English text: checks reject anything not grounded in the facts, and every failure falls back to the template."""

import json
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from pipeline.config import Config
from pipeline.explain import (
    STOP_AFTER_ERRORS,
    ChatWriter,
    Facts,
    WriteFailed,
    build_facts,
    check,
    exact_ids,
    explain_view,
    template_text,
)
from pipeline.fakesite import FakeLiveBench
from pipeline.livebench import make_client
from pipeline.rules import ReleaseView
from pipeline.run import run
from pipeline.store import ExplainCache, Store

from .conftest import FIXTURES
from .test_run import TODAY

Reply = Callable[[Facts], str]


class FakeWriter:
    """Answers with `reply(facts)`, or raises WriteFailed when the reply is an exception."""

    name = "test-llm"

    def __init__(self, *replies: Reply | WriteFailed) -> None:
        self.replies = list(replies)
        self.calls: list[list[dict[str, str]]] = []

    def write(self, messages: list[dict[str, str]]) -> str:
        self.calls.append(list(messages))
        reply = self.replies[min(len(self.calls), len(self.replies)) - 1]
        if isinstance(reply, WriteFailed):
            raise reply
        return reply(json.loads(messages[1]["content"]))


def good(facts: Facts) -> str:
    return "In plain words: " + template_text(facts)


def invents_a_number(facts: Facts) -> str:
    return template_text(facts) + " It is 37 percent cheaper."


def families(config: Config) -> list[str]:
    return sorted({f.name for f in config.families})


def with_explain(config: Config, **changes: object) -> Config:
    return config.model_copy(update={"explain": config.explain.model_copy(update=changes)})


def first_model(view: ReleaseView) -> ReleaseView:
    return view.model_copy(update={"models": view.models[:1]})


# --- facts and checks ----------------------------------------------------------------------------


def test_template_text_passes_the_checks_for_every_fixture_model(
    oct25_view: ReleaseView, nov06_view: ReleaseView, config: Config
) -> None:
    for view in (oct25_view, nov06_view):
        for model in view.models:
            facts = build_facts(view, model.id, config.tie_line)
            assert check(template_text(facts), facts, config.explain, families(config)) == [], model.id


def test_facts_compare_the_leader_with_number_two(nov06_view: ReleaseView, config: Config) -> None:
    facts = build_facts(nov06_view, "gemini-4-neon", config.tie_line)
    assert facts["rank"] == 1 and facts["compared_with"]["model"] == "claude-fable-5.2"
    assert {"category": "Research", "score": 94.5, "joint_with": ["claude-fable-5.2"]} in facts["best_in_field"]


@pytest.mark.parametrize(
    ("extra", "problem"),
    [
        (" It is 37 percent cheaper.", "number 37"),
        (" It is a true powerhouse.", '"powerhouse"'),
        (" It beats gpt-7-ultra easily.", '"gpt-7-ultra"'),
        (" Some say it rivals Mistral.", "names Mistral"),
        (" It is 37th in Coding.", "number 37"),
        (" It answers like GPT-5.", '"GPT-5"'),
        ("\n- a list item", "list"),
    ],
)
def test_checks_catch_anything_not_in_the_facts(
    nov06_view: ReleaseView, config: Config, extra: str, problem: str
) -> None:
    facts = build_facts(nov06_view, "gpt-5.6-terra", config.tie_line)
    problems = check(template_text(facts) + extra, facts, config.explain, families(config))
    assert any(problem in p for p in problems), problems


def test_checks_allow_rounded_numbers_ordinals_and_ids_with_digits(nov06_view: ReleaseView, config: Config) -> None:
    # overall 67.2, cost 1.4, compared with grok-4.7
    facts = build_facts(nov06_view, "gpt-5.6-terra", config.tie_line)
    text = (
        "gpt-5.6-terra ranks #21 of 41 with an overall score of about 67, a little behind grok-4.7. "
        "It is a coding specialist, at #10 in Coding, and its weak spot is Long Agentic. "
        "It costs $1.40 a task against $2.83 for grok-4.7, and takes 15 minutes a task against 32. "
        "It is 10th in Coding, 25th in Long Agentic, a 15-minute model, and less than 1 point behind grok-4.7's score."
    )
    assert check(text, facts, config.explain, families(config)) == []


def test_model_ids_are_written_exactly(nov06_view: ReleaseView, config: Config) -> None:
    facts = build_facts(nov06_view, "gpt-5.6-terra", config.tie_line)
    text = "Gpt-5.6-terra trails Grok-4.7. It is not gpt-5.6-terra-mini."
    assert exact_ids(text, facts) == "gpt-5.6-terra trails grok-4.7. It is not gpt-5.6-terra-mini."


def test_checks_enforce_the_length(nov06_view: ReleaseView, config: Config) -> None:
    facts = build_facts(nov06_view, "gpt-5.6-terra", config.tie_line)
    assert any("words" in p for p in check("gpt-5.6-terra is #21.", facts, config.explain, families(config)))


# --- the LLM loop --------------------------------------------------------------------------------


def test_good_text_is_used_and_cached(nov06_view: ReleaseView, config: Config) -> None:
    writer = FakeWriter(good)
    texts, record, cache = explain_view(nov06_view, config, writer, ExplainCache())
    assert len(writer.calls) == len(nov06_view.models) == record.calls
    assert all(t.source == "llm" and t.text.startswith("In plain words") for t in texts.values())

    again = FakeWriter(good)
    texts2, record2, cache2 = explain_view(nov06_view, config, again, cache)
    assert again.calls == [] and texts2 == texts and cache2 == cache
    assert set(record2.sources.values()) == {"cache"}


def test_failed_checks_get_one_retry_with_the_reasons(nov06_view: ReleaseView, config: Config) -> None:
    writer = FakeWriter(invents_a_number, good)
    texts, record, _ = explain_view(first_model(nov06_view), config, writer, ExplainCache())
    assert record.calls == 2 and texts["gemini-4-neon"].source == "llm"
    assert "number 37" in record.retried["gemini-4-neon"]
    assert "number 37" in writer.calls[1][-1]["content"]


def test_text_that_keeps_failing_uses_the_template_then_stops_asking(nov06_view: ReleaseView, config: Config) -> None:
    view = first_model(nov06_view)
    cache = ExplainCache()
    for run_number in range(1, config.explain.max_failed_attempts + 1):
        writer = FakeWriter(invents_a_number)
        texts, record, cache = explain_view(view, config, writer, cache)
        assert len(writer.calls) == 2
        assert texts["gemini-4-neon"].source == "template"
        assert next(iter(cache.failures.values())).attempts == run_number
        assert "number 37" in record.warnings[0]

    writer = FakeWriter(good)
    texts, record, _ = explain_view(view, config, writer, cache)
    assert writer.calls == [] and texts["gemini-4-neon"].source == "template"
    assert "gave up" in record.warnings[0]


def test_network_errors_use_the_template_and_stop_after_a_few(nov06_view: ReleaseView, config: Config) -> None:
    writer = FakeWriter(WriteFailed("request failed (ReadTimeout)"))
    texts, record, cache = explain_view(nov06_view, config, writer, ExplainCache())
    assert len(writer.calls) == STOP_AFTER_ERRORS
    assert all(t.source == "template" for t in texts.values())
    assert cache.failures == {}  # an outage says nothing about the facts
    assert "ReadTimeout" in record.warnings[0] and "in a row" in record.warnings[-1]


def test_the_call_limit_is_respected(nov06_view: ReleaseView, config: Config) -> None:
    writer = FakeWriter(good)
    texts, record, _ = explain_view(nov06_view, with_explain(config, max_calls_per_run=4), writer, ExplainCache())
    assert record.calls <= 4 and len(writer.calls) <= 4
    assert sum(t.source == "llm" for t in texts.values()) == len(writer.calls)
    assert any("limit of 4 calls" in w for w in record.warnings)


def test_the_time_budget_is_respected(nov06_view: ReleaseView, config: Config) -> None:
    now = [0.0]

    def slow(facts: Facts) -> str:
        now[0] += 200  # each reply takes 200 s
        return good(facts)

    writer = FakeWriter(slow)
    texts, record, _ = explain_view(nov06_view, config, writer, ExplainCache(), clock=lambda: now[0])
    assert len(writer.calls) == 3  # asked at 0, 200 and 400 s; past the 480 s budget after that
    assert any("minutes; trying again next run" in w for w in record.warnings)


def test_without_a_key_every_model_gets_the_template(nov06_view: ReleaseView, config: Config) -> None:
    texts, record, _ = explain_view(nov06_view, config, None, ExplainCache())
    assert all(t.source == "template" and t.writer is None for t in texts.values())
    assert record.calls == 0 and record.warnings == [
        "no API key in DEEPSEEK_API_KEY: models without stored text use the template"
    ]


# --- the HTTP client -----------------------------------------------------------------------------


def chat(handler: Callable[[httpx.Request], httpx.Response], config: Config) -> ChatWriter:
    return ChatWriter(httpx.Client(transport=httpx.MockTransport(handler)), config.explain, "sk-test")


def test_chat_writer_sends_the_key_and_reads_the_reply(config: Config) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"choices": [{"message": {"content": " Two\n lines. "}}]})

    assert chat(handler, config).write([{"role": "user", "content": "{}"}]) == "Two lines."
    assert seen[0].url == "https://api.deepseek.com/chat/completions"
    assert seen[0].headers["authorization"] == "Bearer sk-test"
    assert json.loads(seen[0].content)["model"] == config.explain.model


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500, text="boom"),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, json={"choices": [{"message": {"content": "  "}}]}),
    ],
)
def test_chat_writer_turns_bad_replies_into_write_failed(config: Config, response: httpx.Response) -> None:
    with pytest.raises(WriteFailed):
        chat(lambda _: response, config).write([])


def test_chat_writer_timeouts_never_echo_the_key(config: Config) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    with pytest.raises(WriteFailed) as failure:
        chat(handler, config).write([])
    assert "sk-test" not in str(failure.value) and failure.value.__cause__ is None


# --- in the runner -------------------------------------------------------------------------------


def update(store: Store, config: Config, writer: FakeWriter | None) -> tuple[str | None, str]:
    site = FakeLiveBench({"20261025": FIXTURES / "20261025", "20261106": FIXTURES / "20261106"})
    with make_client(site.transport()) as client:
        outcome = run(client, store, config, TODAY, "test-commit", "test-config", lambda _: None, writer)
    return outcome.commit_message, outcome.report


def test_runner_explains_the_latest_release_and_heals_on_later_runs(tmp_path: Path, config: Config) -> None:
    store = Store(tmp_path / "data")
    update(store, config, None)  # no key yet: template text
    derived = json.loads((store.derived / "20261106.json").read_text())
    assert {e["source"] for e in derived["explanations"].values()} == {"template"}
    assert json.loads((store.derived / "20261025.json").read_text())["explanations"] == {}

    writer = FakeWriter(good)
    message, report = update(store, config, writer)  # no new release, but now there's a key
    assert message == "data: plain-English text for LiveBench 20261106"
    assert "41 newly written by deepseek-v4-flash" in report
    manifest = json.loads((store.derived / "20261106.manifest.json").read_text())
    assert set(manifest["explain"]["sources"].values()) == {"llm"}

    before = {p: p.read_bytes() for p in store.root.rglob("*") if p.is_file()}
    again = FakeWriter(good)
    message, _ = update(store, config, again)
    assert message is None and again.calls == []
    assert before == {p: p.read_bytes() for p in store.root.rglob("*") if p.is_file()}
