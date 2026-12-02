"""Validation: every hard check blocks the release; soft checks only warn."""

import json
import shutil
from pathlib import Path

import pytest

from pipeline.release import Release, ReleaseBlocked, load_release

from .conftest import FIXTURES


@pytest.fixture
def release_dir(tmp_path: Path) -> Path:
    folder = tmp_path / "20261106"
    shutil.copytree(FIXTURES / "20261106", folder, ignore=shutil.ignore_patterns("r2"))
    return folder


def read_table(folder: Path) -> list[str]:
    return (folder / "table.csv").read_text().splitlines()


def write_table(folder: Path, lines: list[str]) -> None:
    (folder / "table.csv").write_text("\n".join(lines) + "\n")


def with_first_score(line: str, value: str) -> str:
    """Replace the first score on a table row (the column after the model id)."""
    model_id, _first, rest = line.split(",", 2)
    return f"{model_id},{value},{rest}"


def blocked_reasons(folder: Path, previous: Release | None = None) -> str:
    with pytest.raises(ReleaseBlocked) as info:
        load_release(folder, "20261106", previous=previous)
    return str(info.value)


def test_unmodified_release_passes(release_dir: Path) -> None:
    release = load_release(release_dir, "20261106")
    assert len(release.scores) == 41


def test_truncated_table_is_blocked(release_dir: Path) -> None:
    write_table(release_dir, read_table(release_dir)[:6])
    assert "at least 10" in blocked_reasons(release_dir)


def test_score_out_of_range_is_blocked(release_dir: Path) -> None:
    lines = read_table(release_dir)
    lines[1] = with_first_score(lines[1], "101.0")
    write_table(release_dir, lines)
    assert "outside 0-100" in blocked_reasons(release_dir)


def test_non_numeric_score_is_blocked(release_dir: Path) -> None:
    lines = read_table(release_dir)
    lines[1] = with_first_score(lines[1], "abc")
    write_table(release_dir, lines)
    assert "not a number" in blocked_reasons(release_dir)


def test_duplicate_model_is_blocked(release_dir: Path) -> None:
    lines = read_table(release_dir)
    write_table(release_dir, lines + [lines[1]])
    assert "duplicate" in blocked_reasons(release_dir)


def test_column_missing_from_categories_is_blocked(release_dir: Path) -> None:
    lines = read_table(release_dir)
    lines[0] = lines[0] + ",mystery"
    lines[1:] = [line + ",50" for line in lines[1:]]
    write_table(release_dir, lines)
    assert "mystery" in blocked_reasons(release_dir)


def test_bad_weight_is_blocked(release_dir: Path) -> None:
    categories = json.loads((release_dir / "categories.json").read_text())
    categories["_overall_weights"]["Coding"] = -1
    (release_dir / "categories.json").write_text(json.dumps(categories))
    assert "weight" in blocked_reasons(release_dir)


def test_missing_required_file_is_blocked(release_dir: Path) -> None:
    (release_dir / "categories.json").unlink()
    assert "categories.json" in blocked_reasons(release_dir)


def test_html_error_page_instead_of_csv_is_blocked(release_dir: Path) -> None:
    (release_dir / "table.csv").write_text("<!DOCTYPE html>\n<html><body>Not found</body></html>\n")
    assert "model" in blocked_reasons(release_dir)


def test_most_previous_models_missing_is_blocked(release_dir: Path, oct25: Release) -> None:
    lines = read_table(release_dir)
    renamed = [lines[0]] + [f"renamed-{i}," + line.split(",", 1)[1] for i, line in enumerate(lines[1:])]
    write_table(release_dir, renamed)
    assert "previous release" in blocked_reasons(release_dir, previous=oct25)


def test_every_failure_is_reported_at_once(release_dir: Path) -> None:
    lines = read_table(release_dir)
    lines[1] = with_first_score(lines[1], "101.0")
    write_table(release_dir, lines + [lines[2]])
    reasons = blocked_reasons(release_dir)
    assert "outside 0-100" in reasons and "duplicate" in reasons


def test_optional_files_missing_only_warn(release_dir: Path) -> None:
    (release_dir / "llm_time.csv").unlink()
    (release_dir / "breakdown.json").unlink()
    release = load_release(release_dir, "20261106")
    assert release.time is None and release.breakdown is None
    assert any("llm_time.csv" in w for w in release.warnings)
    assert any("breakdown.json" in w for w in release.warnings)


def test_model_missing_from_cost_only_warns(release_dir: Path) -> None:
    lines = (release_dir / "cost.csv").read_text().splitlines()
    (release_dir / "cost.csv").write_text("\n".join(lines[:1] + lines[2:]) + "\n")
    release = load_release(release_dir, "20261106")
    assert any("cost.csv" in w and "claude-fable-5.1" in w for w in release.warnings)


def test_category_change_only_warns(release_dir: Path, oct25: Release) -> None:
    trimmed_previous = oct25.model_copy(update={"categories": oct25.categories[:-1]})
    release = load_release(release_dir, "20261106", previous=trimmed_previous)
    assert any("new category" in w and "Design" in w for w in release.warnings)
