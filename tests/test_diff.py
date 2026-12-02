"""Release events, using the real 20261025 -> 20261106 change of leader."""

import pytest

from pipeline.config import Config
from pipeline.diff import Event, release_events
from pipeline.release import Category, Release
from pipeline.rules import ReleaseView, compute_release


def find(events: list[Event], kind: str) -> Event:
    matches = [e for e in events if e.kind == kind]
    assert len(matches) == 1, f"expected one {kind}, got {[e.kind for e in events]}"
    return matches[0]


def test_real_dethroning(oct25_view: ReleaseView, nov06_view: ReleaseView, config: Config) -> None:
    events = release_events(oct25_view, nov06_view, config)
    leader = find(events, "new_leader")
    assert leader.data["model"] == "gemini-4-neon"
    assert leader.data["previous_leader"] == "claude-fable-5.1"
    assert leader.data["lead_over_second"] == pytest.approx(2.56, abs=0.01)
    assert not [e for e in events if e.kind == "shared_lead"]


def test_new_models(oct25_view: ReleaseView, nov06_view: ReleaseView, config: Config) -> None:
    new = find(release_events(oct25_view, nov06_view, config), "new_models")
    assert len(new.data["models"]) == 9
    assert new.data["models"][0] == {"model": "gemini-4-neon", "rank": 1}


def test_harder_release(oct25_view: ReleaseView, nov06_view: ReleaseView, config: Config) -> None:
    harder = find(release_events(oct25_view, nov06_view, config), "harder_release")
    assert harder.data["returning"] == 32
    assert harder.data["lower"] == 29
    assert -2.7 <= harder.data["median_change"] <= -2.6


def test_biggest_moves(oct25_view: ReleaseView, nov06_view: ReleaseView, config: Config) -> None:
    events = release_events(oct25_view, nov06_view, config)
    gain = find(events, "biggest_gain")
    drop = find(events, "biggest_drop")
    assert gain.data["model"] == "muse-spark-1.3"
    assert gain.data["change"] == pytest.approx(5.6, abs=0.1)
    assert drop.data["model"] == "gemma-4-31b"
    assert drop.data["change"] == pytest.approx(-6.3, abs=0.1)


def synthetic_release(date: str, scores: dict[str, float]) -> Release:
    """Ten models with one category; `scores` overrides the defaults."""
    base = {f"filler-{i}": 50.0 - i for i in range(8)}
    base.update(scores)
    return Release(
        date=date,
        categories=[Category(name="Reasoning", columns=["reasoning"], weight=1.0)],
        scores={model: {"Reasoning": value} for model, value in base.items()},
    )


def test_narrow_change_of_leader_is_a_shared_lead(config: Config) -> None:
    before = compute_release(synthetic_release("20260101", {"alpha": 90.0, "beta": 89.0}), config)
    after = compute_release(synthetic_release("20260115", {"alpha": 89.6, "beta": 90.0}), config)
    events = release_events(before, after, config)
    shared = find(events, "shared_lead")
    assert shared.data["model"] == "beta"
    assert not [e for e in events if e.kind == "new_leader"]


def test_same_leader_means_no_leader_event(config: Config) -> None:
    before = compute_release(synthetic_release("20260101", {"alpha": 90.0, "beta": 80.0}), config)
    after = compute_release(synthetic_release("20260115", {"alpha": 91.0, "beta": 80.0}), config)
    kinds = {e.kind for e in release_events(before, after, config)}
    assert not kinds & {"new_leader", "shared_lead"}


def test_small_moves_are_not_events(config: Config) -> None:
    before = compute_release(synthetic_release("20260101", {"alpha": 90.0, "beta": 80.0}), config)
    after = compute_release(synthetic_release("20260115", {"alpha": 91.0, "beta": 81.5}), config)
    kinds = {e.kind for e in release_events(before, after, config)}
    assert not kinds & {"biggest_gain", "biggest_drop", "harder_release"}
