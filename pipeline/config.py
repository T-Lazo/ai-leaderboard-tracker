"""Loads pipeline/config.json, which holds every threshold, band and preset the rules use."""

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict

DEFAULT_CONFIG = Path(__file__).with_name("config.json")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Tier(_Strict):
    letter: str
    name: str
    min: float | None


class Band(_Strict):
    """A label for values `at_most` (inclusive) or `below` (exclusive) a limit; no limit matches anything."""

    label: str
    at_most: float | None = None
    below: float | None = None

    def matches(self, value: float) -> bool:
        if self.at_most is not None:
            return value <= self.at_most
        if self.below is not None:
            return value < self.below
        return True


class ModelTypes(_Strict):
    all_rounder_min_overall: float
    all_rounder_max_spread: float
    specialist_min_overall: float


class CategoryText(_Strict):
    specialist: str
    phrase: str


class Events(_Strict):
    new_leader_margin: float
    category_leader_margin: float
    big_move_min: float
    harder_release_median: float


class Family(_Strict):
    prefix: str
    name: str
    color: str


class Preset(_Strict):
    id: str
    label: str
    weights: Literal["livebench"] | dict[str, float]
    max_cost_per_task: float | None = None


class Config(_Strict):
    tie_line: float
    tiers: list[Tier]
    price_labels: list[Band]
    speed_labels: list[Band]
    model_types: ModelTypes
    category_text: dict[str, CategoryText]
    events: Events
    families: list[Family]
    fallback_family_colors: list[str]
    presets: list[Preset]

    def preset(self, preset_id: str) -> Preset:
        for preset in self.presets:
            if preset.id == preset_id:
                return preset
        raise KeyError(f"unknown preset {preset_id!r}")


def load_config(path: Path = DEFAULT_CONFIG) -> Config:
    return Config.model_validate_json(path.read_text())
