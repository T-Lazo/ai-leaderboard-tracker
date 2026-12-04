"""Ranking rules: overall score, rank, tier, ties, model type and labels.

Pure functions with no I/O. Every number shown on the site comes from here.
"""

from statistics import fmean, pstdev

from pydantic import BaseModel

from .config import Band, Config, Preset, Tier
from .release import Category, Release

RULES_VERSION = 4  # bump whenever a change here alters any output, so manifests show which rules built a page


class FamilyInfo(BaseModel):
    name: str
    color: str


class ModelResult(BaseModel):
    id: str
    family: str
    family_color: str
    crest: list[bool]  # 5x5, row-major, mirrored left-right
    scores: dict[str, float | None]
    overall: float
    rank: int
    tier: str
    tier_name: str
    tied: bool  # less than the tie line below the model ranked directly above
    cost_per_task: float | None
    minutes_per_task: int | None
    price_label: str | None
    speed_label: str | None
    model_type: str
    best_category: str  # highest place in the field (a tie goes to the relatively strongest), even for all-rounders
    weakest_category: str
    one_liner: str
    field_ranks: dict[str, int]
    joint_field_ranks: list[str]  # sorted, so the committed JSON is identical run to run
    previous_rank: int | None
    rank_change: int | None  # positive = moved up
    is_new: bool


class ReleaseView(BaseModel):
    date: str
    categories: list[Category]
    models: list[ModelResult]


# --- weights and overall score -----------------------------------------------------------------


def weights_for(release: Release, preset: Preset) -> dict[str, float]:
    if preset.weights == "livebench":
        return {c.name: c.weight for c in release.categories}
    return {c.name: preset.weights.get(c.name, 1.0) for c in release.categories}


def overall(scores: dict[str, float | None], weights: dict[str, float]) -> float | None:
    """Weighted mean over the categories this model has a score for (blanks are left out, as LiveBench does)."""
    total = 0.0
    total_weight = 0.0
    # a plain loop, not sum(): Python's sum() compensates rounding and the site's JavaScript can't match it
    for name, value in scores.items():
        if value is not None:
            weight = weights.get(name, 1.0)
            total += value * weight
            total_weight += weight
    return total / total_weight if total_weight else None


TIE_TOLERANCE = 1e-9  # so a gap of exactly the tie line, give or take float noise, is never a tie


def is_tied(above: float, score: float, config: Config) -> bool:
    return above - score < config.tie_line - TIE_TOLERANCE


def ranked(release: Release, weights: dict[str, float]) -> list[tuple[str, float]]:
    """(model id, overall) best first; ties in score broken by id so the order is always the same."""
    scored = [(model_id, overall(s, weights)) for model_id, s in release.scores.items()]
    return sorted(((m, o) for m, o in scored if o is not None), key=lambda pair: (-pair[1], pair[0]))


class Standing(BaseModel):
    id: str
    overall: float
    rank: int
    tier: str
    tied: bool


def tier_for(score: float, config: Config) -> Tier:
    return next(t for t in config.tiers if t.min is None or score >= t.min)


def preset_standings(release: Release, config: Config, preset_id: str) -> list[Standing]:
    """The ranking for one "What matters to you?" preset. The site's re-sort must match this exactly."""
    preset = config.preset(preset_id)
    order = ranked(release, weights_for(release, preset))
    if preset.max_cost_per_task is not None:
        cost = release.cost or {}
        limit = preset.max_cost_per_task
        order = [(m, o) for m, o in order if m in cost and cost[m].total_usd / cost[m].tasks < limit]
    return [
        Standing(
            id=model_id,
            overall=score,
            rank=position,
            tier=tier_for(score, config).letter,
            tied=position > 1 and is_tied(order[position - 2][1], score, config),
        )
        for position, (model_id, score) in enumerate(order, start=1)
    ]


def rank_for_preset(release: Release, config: Config, preset_id: str) -> dict[str, int]:
    return {s.id: s.rank for s in preset_standings(release, config, preset_id)}


# --- identity: family and crest ----------------------------------------------------------------


def fnv1a(text: str) -> int:
    """32-bit FNV-1a over UTF-16 code units, so it matches JavaScript's `charCodeAt`-based hash."""
    data = text.encode("utf-16-le")
    h = 2166136261
    for i in range(0, len(data), 2):
        h ^= int.from_bytes(data[i : i + 2], "little")
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def crest(model_id: str) -> list[bool]:
    h = fnv1a(model_id)
    cells = []
    for row in range(5):
        for col in range(5):
            mirrored = col if col < 3 else 4 - col
            cells.append(bool((h >> (row * 3 + mirrored)) & 1))
    return cells


def family_for(model_id: str, config: Config) -> FamilyInfo:
    lowered = model_id.lower()
    matches = [f for f in config.families if lowered.startswith(f.prefix)]
    if matches:
        best = max(matches, key=lambda f: len(f.prefix))
        return FamilyInfo(name=best.name, color=best.color)
    name = lowered.split("-", 1)[0].capitalize()
    palette = config.fallback_family_colors
    return FamilyInfo(name=name, color=palette[fnv1a(name.lower()) % len(palette)])


# --- labels, types and one-liners --------------------------------------------------------------


def band_label(bands: list[Band], value: float | None) -> str | None:
    if value is None:
        return None
    for band in bands:
        if band.matches(value):
            return band.label
    return None


def _relative_strengths(release: Release) -> dict[str, dict[str, float]]:
    """Per model and category: z-score against the field, minus the model's own mean z.

    Positive means the model is better at this category than at its others, relative to everyone else.
    """
    stats: dict[str, tuple[float, float]] = {}
    for cat in release.categories:
        values = [s[cat.name] for s in release.scores.values() if s.get(cat.name) is not None]
        clean = [v for v in values if v is not None]
        if clean:
            stats[cat.name] = (fmean(clean), pstdev(clean))

    relative: dict[str, dict[str, float]] = {}
    for model_id, scores in release.scores.items():
        z = {
            name: (value - stats[name][0]) / stats[name][1] if stats[name][1] else 0.0
            for name, value in scores.items()
            if value is not None and name in stats
        }
        if z:
            mean_z = fmean(z.values())
            relative[model_id] = {name: value - mean_z for name, value in z.items()}
    return relative


def _specialist_label(category: str, config: Config) -> str:
    text = config.category_text.get(category)
    return text.specialist if text else f"{category} specialist"


def _phrase(category: str, config: Config) -> str:
    text = config.category_text.get(category)
    return text.phrase if text else category.lower()


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


def _one_liner(
    model_type: str, best: str, places: dict[str, int], price: str | None, speed: str | None, config: Config
) -> str:
    """Price and speed, then where the model places highest in the field (the same places the site's gold marks)."""
    top = min(places.values(), default=None)
    at = _join([_phrase(c, config) for c, p in places.items() if p == top]) if top else _phrase(best, config)
    place = f"#{top}" if top else "its top place"
    if model_type == "Entry-level":
        lead = " and ".join(x for x in (price, speed) if x)
        body = f"An entry-level model; its best place is {place}, at {at}."
        return f"{lead[:1].upper()}{lead[1:]}. {body}" if lead else body
    lead = " and ".join(x for x in (speed, price) if x)
    body = (
        f"Strong in every category; best at {at}, {place} in the field."
        if model_type == "All-rounder"
        else f"Best at {at}, {place} in the field."
    )
    return f"{lead[:1].upper()}{lead[1:]}. {body}" if lead else body


def _model_type(score: float, rel: dict[str, float], places: dict[str, int], config: Config) -> tuple[str, str, str]:
    """The type label, the best category and the relative weak spot.

    The best category is the model's highest place in the field, so the label agrees with the gold and the
    one-liner; a tie at that place goes to the category it stands out most in. Whether a model is an all-rounder
    still depends on how even its relative strengths are.
    """
    top = min(places.values(), default=None)
    best = max([c for c in rel if places.get(c) == top] or rel, key=lambda name: rel[name])
    strongest = max(rel, key=lambda name: rel[name])
    weakest = min(rel, key=lambda name: rel[name])
    rules = config.model_types
    spread = rel[strongest] - rel[weakest]
    if score >= rules.all_rounder_min_overall and spread < rules.all_rounder_max_spread:
        return "All-rounder", best, weakest
    if score >= rules.specialist_min_overall:
        return _specialist_label(best, config), best, weakest
    return "Entry-level", best, weakest


def _field_ranks(release: Release, model_id: str) -> tuple[dict[str, int], set[str]]:
    ranks: dict[str, int] = {}
    joint: set[str] = set()
    for cat in release.categories:
        mine = release.scores[model_id].get(cat.name)
        if mine is None:
            continue
        others = [s.get(cat.name) for m, s in release.scores.items() if m != model_id]
        ranks[cat.name] = 1 + sum(1 for v in others if v is not None and v > mine)
        if any(v == mine for v in others):
            joint.add(cat.name)
    return ranks, joint


# --- the whole release -------------------------------------------------------------------------


def compute_release(release: Release, config: Config, previous: Release | None = None) -> ReleaseView:
    official = config.preset("official")
    order = ranked(release, weights_for(release, official))
    previous_ranks = rank_for_preset(previous, config, "official") if previous is not None else {}
    relative = _relative_strengths(release)

    models: list[ModelResult] = []
    for position, (model_id, score) in enumerate(order, start=1):
        cost = release.cost.get(model_id) if release.cost else None
        cost_per_task = cost.total_usd / cost.tasks if cost else None
        seconds = release.seconds_per_task.get(model_id) if release.seconds_per_task else None
        price = band_label(config.price_labels, cost_per_task)
        speed = band_label(config.speed_labels, seconds)
        field_ranks, joint = _field_ranks(release, model_id)
        model_type, best, weakest = _model_type(score, relative[model_id], field_ranks, config)
        tier = tier_for(score, config)
        family = family_for(model_id, config)
        previous_rank = previous_ranks.get(model_id)

        models.append(
            ModelResult(
                id=model_id,
                family=family.name,
                family_color=family.color,
                crest=crest(model_id),
                scores=release.scores[model_id],
                overall=score,
                rank=position,
                tier=tier.letter,
                tier_name=tier.name,
                tied=position > 1 and is_tied(order[position - 2][1], score, config),
                cost_per_task=cost_per_task,
                minutes_per_task=round(seconds / 60) if seconds is not None else None,
                price_label=price,
                speed_label=speed,
                model_type=model_type,
                best_category=best,
                weakest_category=weakest,
                one_liner=_one_liner(model_type, best, field_ranks, price, speed, config),
                field_ranks=field_ranks,
                joint_field_ranks=sorted(joint),
                previous_rank=previous_rank,
                rank_change=previous_rank - position if previous_rank is not None else None,
                is_new=previous is not None and previous_rank is None,
            )
        )
    return ReleaseView(date=release.date, categories=release.categories, models=models)
