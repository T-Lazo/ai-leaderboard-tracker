"""Loads and validates one LiveBench release folder.

`load_release` is the only way to get a `Release`: it either passes every hard check (soft
problems go in `warnings`) or raises `ReleaseBlocked` listing all failures at once.
Only table.csv and categories.json are required; the other files are optional.
"""

import csv
import io
import json
import math
from pathlib import Path
from statistics import fmean
from typing import Any

from pydantic import BaseModel, ValidationError

MIN_MODELS = 10
MIN_SHARE_OF_PREVIOUS = 0.5
WEIGHTS_KEY = "_overall_weights"
BLANK = {"", "n/a", "N/A"}


class ReleaseBlocked(Exception):
    def __init__(self, date: str, reasons: list[str]) -> None:
        self.date = date
        self.reasons = reasons
        super().__init__(f"release {date} blocked:\n- " + "\n- ".join(reasons))


class Category(BaseModel):
    name: str
    columns: list[str]
    weight: float


class Cost(BaseModel):
    total_usd: float
    tasks: int


class BreakdownPart(BaseModel):
    name: str
    gloss: str = ""
    tasks: int


class BreakdownCategory(BaseModel):
    parts: list[BreakdownPart]
    scores: dict[str, dict[str, float]]  # model id -> part name -> score


class Release(BaseModel):
    date: str
    categories: list[Category]
    scores: dict[str, dict[str, float | None]]  # model id -> category name -> 0-100 score
    cost: dict[str, Cost] | None = None
    seconds_per_task: dict[str, float] | None = None
    breakdown: dict[str, BreakdownCategory] | None = None
    notes: list[str] = []
    warnings: list[str] = []

    @property
    def time(self) -> dict[str, float] | None:
        return self.seconds_per_task

    @property
    def models(self) -> list[str]:
        return list(self.scores)


def load_release(folder: Path, date: str, previous: Release | None = None) -> Release:
    failures: list[str] = []
    warnings: list[str] = []

    categories = _read_categories(folder, failures, warnings)
    rows = _read_table(folder, failures)
    if categories is None or rows is None:
        raise ReleaseBlocked(date, failures)

    scores = _category_scores(rows, categories, failures, warnings)
    if previous is not None:
        _compare_with_previous(scores, categories, previous, failures, warnings)
    if failures:
        raise ReleaseBlocked(date, failures)

    columns = {name: cat.columns for name, cat in categories.items()}
    return Release(
        date=date,
        categories=list(categories.values()),
        scores=scores,
        cost=_read_cost(folder, scores, columns, warnings),
        seconds_per_task=_read_time(folder, scores, columns, warnings),
        breakdown=_read_breakdown(folder, warnings),
        notes=_read_notes(folder, warnings),
        warnings=warnings,
    )


# --- required files -------------------------------------------------------------------------


def _read_categories(folder: Path, failures: list[str], warnings: list[str]) -> dict[str, Category] | None:
    raw = _read_json(folder / "categories.json", failures)
    if raw is None:
        return None
    if not isinstance(raw, dict):
        failures.append("categories.json is not an object")
        return None

    weights_raw = raw.get(WEIGHTS_KEY, {})
    if not isinstance(weights_raw, dict):
        failures.append(f"categories.json {WEIGHTS_KEY} is not an object")
        weights_raw = {}

    categories: dict[str, Category] = {}
    for name, columns in raw.items():
        if name == WEIGHTS_KEY:
            continue
        if not isinstance(columns, list) or not columns or not all(isinstance(c, str) for c in columns):
            failures.append(f"categories.json entry {name!r} is not a list of column names")
            continue
        categories[name] = Category(name=name, columns=columns, weight=1.0)

    for name, weight in weights_raw.items():
        if not isinstance(weight, (int, float)) or isinstance(weight, bool) or not math.isfinite(weight) or weight <= 0:
            failures.append(f"categories.json weight for {name!r} must be a positive number, got {weight!r}")
        elif name not in categories:
            warnings.append(f"categories.json has a weight for unknown category {name!r}; ignored")
        else:
            categories[name] = categories[name].model_copy(update={"weight": float(weight)})

    if not categories:
        failures.append("categories.json lists no categories")
        return None
    return categories


def _read_table(folder: Path, failures: list[str]) -> list[dict[str, str]] | None:
    path = folder / "table.csv"
    if not path.exists():
        failures.append("missing required file table.csv")
        return None
    reader = csv.DictReader(io.StringIO(path.read_text()))
    if not reader.fieldnames or "model" not in reader.fieldnames:
        failures.append("table.csv has no 'model' column (not a LiveBench table?)")
        return None
    return list(reader)


def _category_scores(
    rows: list[dict[str, str]],
    categories: dict[str, Category],
    failures: list[str],
    warnings: list[str],
) -> dict[str, dict[str, float | None]]:
    if len(rows) < MIN_MODELS:
        failures.append(f"table.csv has {len(rows)} models; expected at least {MIN_MODELS}")

    table_columns = [c for c in rows[0] if c != "model"] if rows else []
    known_columns = {c for cat in categories.values() for c in cat.columns}
    unknown = [c for c in table_columns if c not in known_columns]
    if unknown:
        failures.append(f"table.csv column(s) not listed in categories.json: {', '.join(unknown)}")
    for cat in categories.values():
        if not any(c in table_columns for c in cat.columns):
            warnings.append(f"category {cat.name!r} has no columns in table.csv")

    ids = [row["model"].strip() for row in rows]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        failures.append(f"table.csv has duplicate model id(s): {', '.join(duplicates)}")
    if any(not i for i in ids):
        failures.append("table.csv has a row with an empty model id")

    scores: dict[str, dict[str, float | None]] = {}
    for model_id, row in zip(ids, rows):
        per_category: dict[str, float | None] = {}
        for cat in categories.values():
            values = [_score(row.get(col, ""), model_id, col, failures) for col in cat.columns if col in row]
            present = [v for v in values if v is not None]
            per_category[cat.name] = fmean(present) if present else None
        if all(v is None for v in per_category.values()):
            warnings.append(f"model {model_id!r} has no scores at all; it will not be ranked")
        scores[model_id] = per_category
    return scores


def _score(cell: str | None, model_id: str, column: str, failures: list[str]) -> float | None:
    text = (cell or "").strip()
    if text in BLANK:
        return None
    try:
        value = float(text)
    except ValueError:
        failures.append(f"{model_id} {column}: {text!r} is not a number")
        return None
    if not 0 <= value <= 100:
        failures.append(f"{model_id} {column}: {value} is outside 0-100")
        return None
    return value


def _compare_with_previous(
    scores: dict[str, dict[str, float | None]],
    categories: dict[str, Category],
    previous: Release,
    failures: list[str],
    warnings: list[str],
) -> None:
    kept = len(set(previous.scores) & set(scores))
    if previous.scores and kept / len(previous.scores) < MIN_SHARE_OF_PREVIOUS:
        failures.append(
            f"only {kept} of {len(previous.scores)} models from the previous release ({previous.date}) "
            "are present; the table may be truncated or replaced"
        )
    before = {c.name for c in previous.categories}
    for name in categories:
        if name not in before:
            warnings.append(f"new category since {previous.date}: {name}")
    for name in sorted(before - set(categories)):
        warnings.append(f"category removed since {previous.date}: {name}")


# --- optional files: a missing or broken file only adds a warning -------------------------------


def _read_cost(
    folder: Path,
    scores: dict[str, dict[str, float | None]],
    columns: dict[str, list[str]],
    warnings: list[str],
) -> dict[str, Cost] | None:
    rows = _read_optional_csv(folder / "cost.csv", warnings)
    if rows is None:
        return None
    all_columns = [c for cols in columns.values() for c in cols]
    costs: dict[str, Cost] = {}
    for row in rows:
        total, tasks = 0.0, 0
        for col in all_columns:
            usd, count = _optional_float(row.get(col)), _optional_float(row.get(f"nq_{col}"))
            if usd is not None and count:
                total += usd
                tasks += int(count)
        if tasks:
            costs[row["model"].strip()] = Cost(total_usd=total, tasks=tasks)
    _warn_missing_models("cost.csv", scores, costs, warnings)
    return costs


def _read_time(
    folder: Path,
    scores: dict[str, dict[str, float | None]],
    columns: dict[str, list[str]],
    warnings: list[str],
) -> dict[str, float] | None:
    rows = _read_optional_csv(folder / "llm_time.csv", warnings)
    if rows is None:
        return None
    all_columns = [c for cols in columns.values() for c in cols]
    seconds: dict[str, float] = {}
    for row in rows:
        values = [v for v in (_optional_float(row.get(col)) for col in all_columns) if v is not None]
        if values:
            seconds[row["model"].strip()] = fmean(values)
    _warn_missing_models("llm_time.csv", scores, seconds, warnings)
    return seconds


def _read_breakdown(folder: Path, warnings: list[str]) -> dict[str, BreakdownCategory] | None:
    path = folder / "breakdown.json"
    if not path.exists():
        warnings.append("optional file breakdown.json is missing")
        return None
    try:
        raw = json.loads(path.read_text())
        return {
            name: BreakdownCategory(
                parts=[BreakdownPart.model_validate(p) for p in body["parts"]],
                scores={model: entry["scores"] for model, entry in body["models"].items()},
            )
            for name, body in raw.items()
        }
    except (json.JSONDecodeError, KeyError, TypeError, AttributeError, ValidationError) as error:
        warnings.append(f"breakdown.json could not be read ({error.__class__.__name__}); breakdown hidden")
        return None


def _read_notes(folder: Path, warnings: list[str]) -> list[str]:
    path = folder / "notes.json"
    if not path.exists():
        warnings.append("optional file notes.json is missing")
        return []
    try:
        raw = json.loads(path.read_text())
    except json.JSONDecodeError:
        warnings.append("notes.json is not valid JSON; notes hidden")
        return []
    if not isinstance(raw, list) or not all(isinstance(n, str) for n in raw):
        warnings.append("notes.json is not a list of strings; notes hidden")
        return []
    return raw


# --- helpers -----------------------------------------------------------------------------------


def _read_json(path: Path, failures: list[str]) -> Any:
    if not path.exists():
        failures.append(f"missing required file {path.name}")
        return None
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError as error:
        failures.append(f"{path.name} is not valid JSON ({error.msg})")
        return None


def _read_optional_csv(path: Path, warnings: list[str]) -> list[dict[str, str]] | None:
    if not path.exists():
        warnings.append(f"optional file {path.name} is missing")
        return None
    reader = csv.DictReader(io.StringIO(path.read_text()))
    if not reader.fieldnames or "model" not in reader.fieldnames:
        warnings.append(f"{path.name} has no 'model' column; ignored")
        return None
    return list(reader)


def _optional_float(cell: str | None) -> float | None:
    text = (cell or "").strip()
    if text in BLANK:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def _warn_missing_models(
    filename: str,
    scores: dict[str, dict[str, float | None]],
    found: dict[str, Any],
    warnings: list[str],
) -> None:
    missing = [m for m in scores if m not in found]
    if missing:
        warnings.append(f"{filename} has no usable row for: {', '.join(missing)}")
