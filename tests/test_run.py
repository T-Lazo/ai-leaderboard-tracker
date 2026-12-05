"""End-to-end update runs against the offline fake site, in a temporary data folder."""

import json
import shutil
from datetime import date
from pathlib import Path

import pytest

from pipeline.config import Config
from pipeline.fakesite import FakeLiveBench
from pipeline.guard import paths_outside
from pipeline.livebench import make_client
from pipeline.run import Outcome, main, run
from pipeline.store import Store

from .conftest import FIXTURES

TODAY = date(2026, 12, 2)


def update(site: FakeLiveBench, store: Store, config: Config) -> Outcome:
    with make_client(site.transport()) as client:
        return run(client, store, config, TODAY, "test-commit", "test-config", lambda _: None)


@pytest.fixture
def site() -> FakeLiveBench:
    return FakeLiveBench({"20261025": FIXTURES / "20261025", "20261106": FIXTURES / "20261106"})


@pytest.fixture
def store(tmp_path: Path) -> Store:
    return Store(tmp_path / "data")


def test_first_run_backfills_every_release(site: FakeLiveBench, store: Store, config: Config) -> None:
    outcome = update(site, store, config)
    assert outcome.status == "updated" and outcome.stored == ["20261025", "20261106"]
    assert outcome.commit_message == "data: LiveBench 20261025, 20261106"

    index = json.loads((store.root / "releases.json").read_text())
    assert index["latest"] == "20261106"
    assert [r["outcome"] for r in index["releases"]] == ["first", "new_leader"]
    assert index["releases"][-1]["leader"]["id"] == "gemini-4-neon"
    derived = json.loads((store.derived / "20261106.json").read_text())
    assert derived["view"]["models"][0]["id"] == "gemini-4-neon"
    assert "new_leader" in [e["kind"] for e in derived["events"]]
    manifest = json.loads((store.derived / "20261106.manifest.json").read_text())
    assert manifest["pipeline_commit"] == "test-commit" and manifest["upstream"]["table.csv"]["sha256"]


def test_second_run_changes_nothing(site: FakeLiveBench, store: Store, config: Config) -> None:
    update(site, store, config)
    before = {p: p.read_bytes() for p in store.root.rglob("*") if p.is_file()}
    assert update(site, store, config).status == "no_change"
    assert before == {p: p.read_bytes() for p in store.root.rglob("*") if p.is_file()}


def test_in_place_edit_becomes_a_new_revision(site: FakeLiveBench, store: Store, config: Config) -> None:
    update(site, store, config)
    first_table = (store.snapshots / "20261106" / "table.csv").read_bytes()
    site.releases["20261106"] = FIXTURES / "20261106" / "r2"

    outcome = update(site, store, config)
    assert outcome.status == "updated"
    assert outcome.commit_message == "data: LiveBench 20261106 (updated)"
    assert (store.snapshots / "20261106" / "table.csv").read_bytes() == first_table  # r1 untouched
    assert (store.snapshots / "20261106" / "r2" / "table.csv").exists()
    derived = json.loads((store.derived / "20261106.json").read_text())
    assert derived["revision"] == 2 and len(derived["view"]["models"]) == 42


def test_blocked_release_leaves_data_untouched(tmp_path: Path, store: Store, config: Config) -> None:
    broken = tmp_path / "broken"
    shutil.copytree(FIXTURES / "20261106", broken, ignore=shutil.ignore_patterns("r2"))
    lines = (broken / "table.csv").read_text().splitlines()
    (broken / "table.csv").write_text("\n".join(lines[:5]) + "\n")
    site = FakeLiveBench({"20261025": FIXTURES / "20261025", "20261106": broken})

    outcome = update(site, store, config)
    assert outcome.status == "blocked"
    assert outcome.stored == ["20261025"]  # the good release before it still goes in
    assert outcome.issue_title == "Update blocked: LiveBench 20261106"
    assert "at least 10" in outcome.report
    assert not (store.snapshots / "20261106").exists()
    assert not (store.derived / "20261106.json").exists()


def test_dry_run_is_offline_and_succeeds(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["--dry-run", "--fixtures", str(FIXTURES), "--today", "2026-12-02"]) == 0
    out = capsys.readouterr().out
    assert "status: updated" in out and "derived/20261106.json" in out


def test_guard_rejects_changes_outside_data() -> None:
    porcelain = "?? data/derived/20261106.json\n M pipeline/rules.py\nR  data/a.json -> src/b.json\n"
    assert paths_outside(porcelain) == ["pipeline/rules.py", "src/b.json"]
    assert paths_outside("?? data/releases.json\n M data/snapshots/20261106/r2/table.csv\n") == []
