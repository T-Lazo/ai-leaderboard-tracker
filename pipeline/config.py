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
    description: str  # shown on the site; a category missing here still works, with a generic text and icon
    icon: str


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


class Explain(_Strict):
    """The plain-English step: which model writes the text, and the checks every text must pass."""

    provider: str
    base_url: str  # any OpenAI-compatible chat completions API
    model: str
    api_key_env: str  # name of the environment variable holding the key; the key itself never goes in config
    timeout_seconds: float
    max_output_tokens: int  # includes any thinking the model does before it writes; too low gives an empty reply
    max_calls_per_run: int
    max_failed_attempts: int  # per facts: after this many failed runs, stop asking and keep the template text
    min_words: int
    max_words: int
    banned_words: list[str]
    known_names: list[str]  # companies and products the text may only name if they appear in the facts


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
    explain: Explain

    def preset(self, preset_id: str) -> Preset:
        for preset in self.presets:
            if preset.id == preset_id:
                return preset
        raise KeyError(f"unknown preset {preset_id!r}")


def load_config(path: Path = DEFAULT_CONFIG) -> Config:
    return Config.model_validate_json(path.read_text())
