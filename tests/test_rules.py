"""Expected values from the real 20261106 LiveBench release."""

import pytest

from pipeline.config import Config
from pipeline.release import Release
from pipeline.rules import ModelResult, ReleaseView, compute_release, crest, family_for, rank_for_preset


def by_id(view: ReleaseView) -> dict[str, ModelResult]:
    return {m.id: m for m in view.models}


def test_overall_uses_livebench_published_weights(nov06_view: ReleaseView) -> None:
    models = by_id(nov06_view)
    assert round(models["claude-fable-5.2"].overall, 1) == 84.9  # equal weights would give 85.6
    assert round(models["gemini-4-neon"].overall, 1) == 87.4
    assert nov06_view.models[0].id == "gemini-4-neon"
    assert [m.rank for m in nov06_view.models] == list(range(1, 42))


def test_equal_weights_change_nine_ranks(nov06: Release, config: Config) -> None:
    official = rank_for_preset(nov06, config, "official")
    equal = rank_for_preset(nov06, config, "equal")
    assert len(official) == len(equal) == 41
    assert sum(1 for model_id in official if official[model_id] != equal[model_id]) == 9


def test_near_ties_are_marked(nov06_view: ReleaseView) -> None:
    first, second, third = nov06_view.models[:3]
    assert second.overall - third.overall < 0.02
    assert third.tied is True
    assert second.tied is False  # 2.56 behind #1
    assert first.tied is False


def test_tiers(nov06_view: ReleaseView) -> None:
    models = by_id(nov06_view)
    assert (models["gemini-4-neon"].tier, models["gemini-4-neon"].tier_name) == ("S", "Leader")
    assert sum(1 for m in nov06_view.models if m.tier == "A") == 8
    assert models["gemma-4-31b"].tier == "E"


def test_cost_and_time_per_task(nov06_view: ReleaseView) -> None:
    neon = by_id(nov06_view)["gemini-4-neon"]
    assert neon.cost_per_task == pytest.approx(2.32, abs=0.005)
    assert neon.minutes_per_task == 100
    assert (neon.price_label, neon.speed_label) == ("mid-priced", "slow")


# a specialist is named after its highest place in the field, so the label agrees with the gold and the one-liner
@pytest.mark.parametrize(
    ("model_id", "model_type"),
    [
        # #1 at both browser and research: the tie goes to the one it stands out most in
        ("gemini-4-neon", "Browser specialist"),
        ("gpt-6.2-astra", "All-rounder"),
        ("gpt-6.1-terra", "Browser specialist"),
        ("gemini-4-argon", "Reasoning specialist"),
        # its relative strength is data analysis (#26), but it places highest at design (#23)
        ("glm-5.3-flash", "Design specialist"),
        ("gemma-4-31b", "Entry-level"),
    ],
)
def test_model_types(nov06_view: ReleaseView, model_id: str, model_type: str) -> None:
    assert by_id(nov06_view)[model_id].model_type == model_type


def test_one_liners(nov06_view: ReleaseView) -> None:
    models = by_id(nov06_view)
    # the "best at" part names the model's highest place in the field (ties list every category at that place)
    assert models["gemini-4-neon"].one_liner == (
        "Slow and mid-priced. Best at browser tasks and research, #1 in the field."
    )
    assert models["gpt-6.1-sol"].one_liner == (
        "Fast and affordable. Strong in every category; best at browser tasks, #2 in the field."
    )
    assert models["gemma-4-31b"].one_liner == (
        "Low-cost and medium speed. An entry-level model; its best place is #39, at design tasks."
    )


def test_field_ranks(nov06_view: ReleaseView) -> None:
    neon = by_id(nov06_view)["gemini-4-neon"]
    assert neon.field_ranks == {
        "Long Agentic": 2,
        "Reasoning": 17,
        "Coding": 3,
        "Browser": 1,
        "Data Analysis": 2,
        "Research": 1,
        "Design": 5,
    }
    # Research: level with claude-fable-5.2 on 94.5. Coding: level with claude-fable-5.1 on 89.7.
    assert neon.joint_field_ranks == ["Coding", "Research"]


def test_rank_changes_against_previous_release(nov06_view: ReleaseView) -> None:
    models = by_id(nov06_view)
    assert models["gemini-4-neon"].is_new and models["gemini-4-neon"].rank_change is None
    assert models["gpt-6-astra"].rank_change == -2  # #2 -> #4
    assert models["claude-fable-5.1"].rank_change == -4  # #1 -> #5
    assert sum(1 for m in nov06_view.models if m.is_new) == 9


def test_missing_time_file_degrades_gracefully(oct25: Release, oct25_view: ReleaseView) -> None:
    assert oct25.time is None
    assert any("llm_time.csv" in w for w in oct25.warnings)
    top = oct25_view.models[0]
    assert top.minutes_per_task is None and top.speed_label is None
    assert top.one_liner  # still has text


def test_in_place_edit_adds_a_model(nov06_r2: Release, oct25: Release, config: Config) -> None:
    view = compute_release(nov06_r2, config, previous=oct25)
    assert len(view.models) == 42
    ergo = by_id(view)["ergo-1.0"]
    assert ergo.is_new and ergo.family == "Ergo"
    assert ergo.scores["Browser"] == 0.0


def test_family_lookup(config: Config) -> None:
    assert family_for("smaug-nemotron-3.5-nvfp4", config).name == "Nemotron"
    assert family_for("deepseek-v4.1-flash-1017", config).name == "DeepSeek"
    unknown = family_for("ergo-1.0", config)
    assert unknown.name == "Ergo"
    assert unknown.color == family_for("ergo-2.0", config).color  # same family, same colour


def test_crest_matches_the_javascript_implementation() -> None:
    # Reference bits from the JavaScript implementation (FNV-1a, 5x5 mirrored).
    assert "".join("1" if b else "0" for b in crest("gemini-4-neon")) == "0101011011000001111110001"
    assert "".join("1" if b else "0" for b in crest("claude-fable-5.2")) == "0111010101001000101001010"
