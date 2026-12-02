"""Compares two consecutive releases and reports notable events (new #1, new models, big moves).

Note: score changes across releases mix model changes with question changes, because LiveBench
swaps questions between releases. Prefer rank changes when presenting movement.
"""

from statistics import median
from typing import Any

from pydantic import BaseModel

from .config import Config
from .rules import ReleaseView


class Event(BaseModel):
    kind: str
    data: dict[str, Any]


def release_events(previous: ReleaseView, current: ReleaseView, config: Config) -> list[Event]:
    return [
        *_leader_events(previous, current, config),
        *_new_model_events(previous, current),
        *_movement_events(previous, current, config),
        *_category_leader_events(previous, current, config),
    ]


def _leader_events(previous: ReleaseView, current: ReleaseView, config: Config) -> list[Event]:
    if not previous.models or len(current.models) < 2:
        return []
    old, new, second = previous.models[0], current.models[0], current.models[1]
    if old.id == new.id:
        return []
    lead = new.overall - second.overall
    data = {
        "model": new.id,
        "previous_leader": old.id,
        "score": new.overall,
        "lead_over_second": lead,
        "second": second.id,
    }
    kind = "new_leader" if lead > config.events.new_leader_margin else "shared_lead"
    return [Event(kind=kind, data=data)]


def _new_model_events(previous: ReleaseView, current: ReleaseView) -> list[Event]:
    before = {m.id for m in previous.models}
    new = [{"model": m.id, "rank": m.rank} for m in current.models if m.id not in before]
    return [Event(kind="new_models", data={"models": new})] if new else []


def _movement_events(previous: ReleaseView, current: ReleaseView, config: Config) -> list[Event]:
    before = {m.id: m.overall for m in previous.models}
    changes = {m.id: m.overall - before[m.id] for m in current.models if m.id in before}
    if not changes:
        return []

    events: list[Event] = []
    threshold = config.events.big_move_min
    top_gain = max(changes, key=lambda m: (changes[m], m))
    if changes[top_gain] >= threshold:
        events.append(Event(kind="biggest_gain", data={"model": top_gain, "change": changes[top_gain]}))
    top_drop = min(changes, key=lambda m: (changes[m], m))
    if changes[top_drop] <= -threshold:
        events.append(Event(kind="biggest_drop", data={"model": top_drop, "change": changes[top_drop]}))

    typical = median(changes.values())
    if typical <= config.events.harder_release_median:
        events.append(
            Event(
                kind="harder_release",
                data={
                    "returning": len(changes),
                    "lower": sum(1 for c in changes.values() if c < 0),
                    "median_change": typical,
                },
            )
        )
    return events


def _category_leader_events(previous: ReleaseView, current: ReleaseView, config: Config) -> list[Event]:
    events: list[Event] = []
    before_names = {c.name for c in previous.categories}
    for category in current.categories:
        if category.name not in before_names:
            continue
        old_order = _category_order(previous, category.name)
        new_order = _category_order(current, category.name)
        if not old_order or len(new_order) < 2 or old_order[0][0] == new_order[0][0]:
            continue
        lead = new_order[0][1] - new_order[1][1]
        if lead > config.events.category_leader_margin:
            events.append(
                Event(
                    kind="category_leader",
                    data={
                        "category": category.name,
                        "model": new_order[0][0],
                        "previous_leader": old_order[0][0],
                        "lead": lead,
                    },
                )
            )
    return events


def _category_order(view: ReleaseView, category: str) -> list[tuple[str, float]]:
    scored = [(m.id, m.scores.get(category)) for m in view.models]
    return sorted(((m, s) for m, s in scored if s is not None), key=lambda pair: (-pair[1], pair[0]))
