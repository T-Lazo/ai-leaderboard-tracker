"""The site's generated schema and parity cases must match the current pipeline, and presets rank as documented."""

from pipeline.config import Config
from pipeline.contract import parity_cases, stale_files
from pipeline.release import Release
from pipeline.rules import is_tied, overall, preset_standings, rank_for_preset


def test_site_contract_files_are_up_to_date() -> None:
    assert stale_files() == [], "run: uv run python -m pipeline.contract"


def test_official_preset_matches_the_release_view(nov06: Release, config: Config) -> None:
    standings = preset_standings(nov06, config, "official")
    assert [s.id for s in standings[:3]] == ["gemini-4-neon", "claude-fable-5.2", "gpt-6.2-astra"]
    assert standings[0].tier == "S" and not standings[0].tied
    assert standings[2].tied  # 0.01 behind #2


def test_budget_preset_keeps_only_models_under_one_dollar(nov06: Release, config: Config) -> None:
    cost = nov06.cost or {}
    kept = rank_for_preset(nov06, config, "budget")
    assert kept and all(cost[m].total_usd / cost[m].tasks < 1.0 for m in kept)
    assert sorted(kept.values()) == list(range(1, len(kept) + 1))


def test_a_gap_of_exactly_the_tie_line_is_not_a_tie(config: Config) -> None:
    # 70.5157... vs 69.5157...: the true gap is 1.0, but float rounding can land either side of it
    assert not is_tied(70.51578947368421, 69.51578947368422, config)
    assert not is_tied(70.5, 69.5, config)
    assert is_tied(70.5, 69.51, config)


def test_overall_adds_up_in_category_order(config: Config) -> None:
    weights = {"a": 1.5, "b": 1.0, "c": 3.0}
    scores: dict[str, float | None] = {"a": 40.0, "b": 82.4, "c": 69.5, "d": None}
    total = 40.0 * 1.5 + 82.4 * 1.0 + 69.5 * 3.0  # left to right, as JavaScript does
    assert overall(scores, weights) == total / 5.5


def test_parity_cases_cover_every_preset(config: Config) -> None:
    for case in parity_cases(config):
        assert set(case.expected) == {p.id for p in config.presets}
