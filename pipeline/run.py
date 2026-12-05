"""Runs one update: detect, fetch, validate, store, recompute, then plain-English text for the latest release.

Usage:
    python -m pipeline.run                 update data/ from livebench.ai
    python -m pipeline.run --dry-run       same steps against tests/fixtures, offline, in a temp folder
    python -m pipeline.run --dry-run --data-dir X   same, but keep the output in X (e.g. to build the site)

The LLM is called only when its API key is set (DEEPSEEK_API_KEY by default), dry run or not; without it, every
model gets the template text.

Exit codes: 0 = nothing new or updated; 2 = a release was blocked by validation (the live data is
untouched); anything else = an unexpected error. On GitHub Actions it also writes step outputs
(status, commit_message, issue_title) and a job summary.

Catch: new data is validated in a temporary staging folder; only data that passes is copied into data/.
The plain-English step runs on every run, even with no new release, so a failed or missing LLM text heals
itself later; it only writes files when the text changed.
"""

import argparse
import hashlib
import logging
import os
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel

from .config import DEFAULT_CONFIG, Config, load_config
from .detect import detect
from .diff import Event, release_events
from .explain import ChatWriter, Writer, explain_view
from .fakesite import FakeLiveBench
from .livebench import ALL_FILES, FileRecord, download, make_client
from .release import ReleaseBlocked, load_release
from .rules import RULES_VERSION, ReleaseView, compute_release
from .store import DerivedRelease, IndexLeader, Manifest, ReleaseEntry, Store

EXIT_BLOCKED = 2


class Outcome(BaseModel):
    status: Literal["no_change", "updated", "blocked"]
    stored: list[str] = []
    commit_message: str | None = None
    issue_title: str | None = None
    report: str


def run(
    client: httpx.Client,
    store: Store,
    config: Config,
    today: date,
    pipeline_commit: str,
    config_sha256: str,
    sleep: Callable[[float], None],
    writer: Writer | None = None,
) -> Outcome:
    outcome = _update(client, store, config, today, pipeline_commit, config_sha256, sleep)
    message, lines = explain_latest(store, config, writer)
    return outcome.model_copy(
        update={
            "commit_message": outcome.commit_message or message,
            "report": "\n\n".join([outcome.report, *lines]) if lines else outcome.report,
        }
    )


def _update(
    client: httpx.Client,
    store: Store,
    config: Config,
    today: date,
    pipeline_commit: str,
    config_sha256: str,
    sleep: Callable[[float], None],
) -> Outcome:
    known = store.known_dates()
    latest = max(known) if known else None
    latest_meta = store.meta(latest) if latest else None
    detection = detect(client, known, latest_meta.files if latest_meta else None, today, sleep)
    if detection.nothing:
        return Outcome(status="no_change", report="No new or edited LiveBench release.")

    edited = detection.edited_date
    todo = sorted(set(detection.new_dates) | ({edited} if edited else set()))
    stored: list[str] = []
    blocked: ReleaseBlocked | None = None
    for day in todo:
        try:
            _fetch_validate_store(client, store, day, sleep)
        except ReleaseBlocked as error:
            blocked = error
            break
        stored.append(day)

    if stored:
        rebuild_derived(store, config, min(stored), pipeline_commit, config_sha256)

    commit_message = _commit_message(stored, edited) if stored else None
    if blocked is not None:
        return Outcome(
            status="blocked",
            stored=stored,
            commit_message=commit_message,
            issue_title=f"Update blocked: LiveBench {blocked.date}",
            report=_blocked_report(blocked, stored),
        )
    return Outcome(status="updated", stored=stored, commit_message=commit_message, report=_updated_report(store, stored, edited))


def _index_entry(day: str, revision: int, models: int, view: ReleaseView, events: list[Event], first: bool) -> ReleaseEntry:
    """One line of the release index: its size, its #1, and how that #1 got there."""
    kinds = {e.kind for e in events}
    outcome = "first" if first else next((k for k in ("new_leader", "shared_lead") if k in kinds), "held")
    top = view.models[0] if view.models else None
    leader = IndexLeader(id=top.id, family_color=top.family_color, crest=top.crest) if top else None
    return ReleaseEntry(date=day, revision=revision, models=models, outcome=outcome, leader=leader)


def _fetch_validate_store(client: httpx.Client, store: Store, day: str, sleep: Callable[[float], None]) -> None:
    previous_day = max((d for d in store.known_dates() if d < day), default=None)
    previous = store.load(previous_day) if previous_day else None
    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with tempfile.TemporaryDirectory() as tmp:
        staging = Path(tmp)
        records: dict[str, FileRecord] = {}
        for name in ALL_FILES:
            record, body = download(client, day, name, sleep)
            records[name] = record
            if body is not None:
                (staging / name).write_bytes(body)
        release = load_release(staging, day, previous=previous)  # raises ReleaseBlocked
        store.save_snapshot(day, staging, records, fetched_at, release.warnings)


def rebuild_derived(store: Store, config: Config, from_date: str, pipeline_commit: str, config_sha256: str) -> None:
    """Recompute derived JSON for `from_date` and every later release (their rank changes depend on it)."""
    dates = sorted(store.known_dates())
    releases = {d: store.load(d) for d in dates}
    entries: list[ReleaseEntry] = []
    for i, day in enumerate(dates):
        release = releases[day]
        revision = store.revision(day)
        previous = releases[dates[i - 1]] if i else None
        view = compute_release(release, config, previous=previous)
        events = release_events(compute_release(previous, config), view, config) if previous else []
        entries.append(_index_entry(day, revision, len(release.scores), view, events, first=previous is None))
        if day < from_date:
            continue
        meta = store.meta(day)
        if meta is None:
            raise RuntimeError(f"snapshot {day} has no _meta.json; the data folder is inconsistent")
        store.write_derived(
            DerivedRelease(
                date=day,
                revision=revision,
                view=view,
                events=events,
                warnings=meta.warnings,
                notes=release.notes,
                breakdown=release.breakdown,
            ),
            Manifest(
                date=day,
                revision=revision,
                fetched_at=meta.fetched_at,
                upstream=meta.files,
                rules_version=RULES_VERSION,
                config_sha256=config_sha256,
                pipeline_commit=pipeline_commit,
                warnings=meta.warnings,
            ),
        )
    store.write_index(entries)


def explain_latest(store: Store, config: Config, writer: Writer | None) -> tuple[str | None, list[str]]:
    """Plain-English text for the latest release. Returns a commit message if any file changed, and report lines."""
    known = store.known_dates()
    loaded = store.load_derived(max(known)) if known else None
    if loaded is None:
        return None, []
    derived, manifest = loaded
    cache = store.load_explain_cache()
    texts, record, kept = explain_view(derived.view, config, writer, cache)

    message = None
    if texts != derived.explanations:
        store.write_derived(
            derived.model_copy(update={"explanations": texts}), manifest.model_copy(update={"explain": record})
        )
        message = f"data: plain-English text for LiveBench {derived.date}"
    if kept != cache:
        store.save_explain_cache(kept)
        message = message or f"data: plain-English retry state for LiveBench {derived.date}"

    counts = {source: list(record.sources.values()).count(source) for source in ("cache", "llm", "template")}
    lines = [
        f"Plain-English text for {derived.date}: {counts['llm']} newly written by {record.writer}, "
        f"{counts['cache']} reused, {counts['template']} from the template ({record.calls} LLM calls)."
    ]
    if record.warnings:
        lines.append("\n".join(f"- warning: {w}" for w in record.warnings))
    return message, lines


def _commit_message(stored: list[str], edited: str | None) -> str:
    labels = [f"{d} (updated)" if d == edited else d for d in stored]
    return "data: LiveBench " + ", ".join(labels)


def _blocked_report(blocked: ReleaseBlocked, stored: list[str]) -> str:
    lines = [
        f"LiveBench release **{blocked.date}** was **not published**: it failed validation.",
        "The live site still shows the last good data. The pipeline retries every hour and comments here again only if the failed checks change.",
        "",
        "Failed checks:",
        *[f"- {reason}" for reason in blocked.reasons],
    ]
    if stored:
        lines += ["", f"Releases stored before it in this run: {', '.join(stored)}."]
    return "\n".join(lines)


def _updated_report(store: Store, stored: list[str], edited: str | None) -> str:
    lines = ["Stored and recomputed:"]
    for day in stored:
        meta = store.meta(day)
        note = " (in-place edit)" if day == edited else ""
        lines.append(f"- {day}, revision {meta.revision if meta else '?'}{note}")
        for warning in meta.warnings if meta else []:
            lines.append(f"  - warning: {warning}")
    return "\n".join(lines)


# --- command line ------------------------------------------------------------------------------


def _pipeline_commit() -> str:
    if sha := os.environ.get("GITHUB_SHA"):
        return sha
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _write_github_outputs(outcome: Outcome) -> None:
    if path := os.environ.get("GITHUB_OUTPUT"):
        with open(path, "a") as out:
            out.write(f"status={outcome.status}\n")
            out.write(f"commit_message={outcome.commit_message or ''}\n")
            out.write(f"issue_title={outcome.issue_title or ''}\n")
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a") as summary:
            summary.write(f"## LiveBench update: {outcome.status}\n\n{outcome.report}\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline.run", description=__doc__.split("\n")[0])
    parser.add_argument("--data-dir", type=Path, help="where data lives (default: data; a dry run uses a temp folder)")
    parser.add_argument("--dry-run", action="store_true", help="use tests/fixtures offline, without touching data/")
    parser.add_argument("--fixtures", type=Path, default=Path("tests/fixtures"))
    parser.add_argument("--today", type=date.fromisoformat, default=date.today())
    parser.add_argument("--report", type=Path, help="also write the report (markdown) to this file")
    args = parser.parse_args(argv)

    logging.basicConfig(format="::warning::%(message)s" if os.environ.get("GITHUB_ACTIONS") else "%(levelname)s: %(message)s")
    config = load_config()
    api_key = os.environ.get(config.explain.api_key_env, "").strip()
    config_sha256 = hashlib.sha256(DEFAULT_CONFIG.read_bytes()).hexdigest()

    with tempfile.TemporaryDirectory() as tmp:
        if args.dry_run:
            site = FakeLiveBench({d: args.fixtures / d for d in ("20261025", "20261106")})
            client = make_client(site.transport())
            store = Store(args.data_dir or Path(tmp) / "data")
            sleep: Callable[[float], None] = lambda _: None
        else:
            client = make_client()
            store = Store(args.data_dir or Path("data"))
            sleep = time.sleep
        with client, httpx.Client() as llm_client:
            writer = ChatWriter(llm_client, config.explain, api_key) if api_key else None
            outcome = run(client, store, config, args.today, _pipeline_commit(), config_sha256, sleep, writer)
        if args.dry_run and args.data_dir is None:
            written = sorted(str(p.relative_to(store.root)) for p in store.root.rglob("*") if p.is_file())
            outcome.report += "\n\nDry run wrote (then discarded):\n" + "\n".join(f"- {w}" for w in written)

    print(f"status: {outcome.status}")
    if outcome.commit_message:
        print(f"commit: {outcome.commit_message}")
    print(outcome.report)
    if args.report:
        args.report.write_text(outcome.report + "\n")
    _write_github_outputs(outcome)
    return EXIT_BLOCKED if outcome.status == "blocked" else 0


if __name__ == "__main__":
    sys.exit(main())
