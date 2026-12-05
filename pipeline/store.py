"""Reads and writes the data/ folder: raw snapshots, derived JSON for the site, manifests and the index.

Layout:
    data/snapshots/<date>/          files as fetched (revision 1) + _meta.json
    data/snapshots/<date>/r2/       a later in-place edit of the same release (never overwrites r1)
    data/derived/<date>.json        everything the site shows for that release
    data/derived/<date>.manifest.json   what it was built from
    data/releases.json              list of releases, newest last
    data/explain-cache.json         plain-English texts already written, by facts hash

Catch: only data that passed validation is ever written here; callers validate in a staging folder first.
"""

import hashlib
import re
import shutil
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from .diff import Event
from .livebench import FileRecord
from .release import BreakdownCategory, Release, load_release
from .rules import ReleaseView

META_FILE = "_meta.json"
DATE_DIR = re.compile(r"^\d{8}$")
REVISION_DIR = re.compile(r"^r(\d+)$")


class SnapshotMeta(BaseModel):
    date: str
    revision: int
    fetched_at: str
    files: dict[str, FileRecord]
    warnings: list[str] = []  # from validation at fetch time, when the previous release was known


class Explanation(BaseModel):
    """A model's plain-English profile text. `source` says whether an LLM wrote it or the template did."""

    text: str
    source: Literal["llm", "template"]
    writer: str | None  # the LLM's model id, when source is "llm"
    prompt_version: int


class DerivedRelease(BaseModel):
    date: str
    revision: int
    view: ReleaseView
    events: list[Event]
    warnings: list[str]
    notes: list[str]
    breakdown: dict[str, BreakdownCategory] | None
    explanations: dict[str, Explanation] = {}  # filled for the latest release only


class ExplainRecord(BaseModel):
    provider: str
    writer: str
    prompt_version: int
    sources: dict[str, Literal["cache", "llm", "template"]]  # per model, where this run's text came from
    calls: int
    retried: dict[str, str] = {}  # per model, why the LLM's first text was rejected (for tuning the prompt)
    warnings: list[str]


class Manifest(BaseModel):
    date: str
    revision: int
    fetched_at: str
    upstream: dict[str, FileRecord]
    rules_version: int
    config_sha256: str
    pipeline_commit: str
    warnings: list[str]
    explain: ExplainRecord | None = None
    build: dict[str, str] | None = None  # filled by the deploy step


class CachedText(BaseModel):
    text: str
    writer: str
    prompt_version: int


class FailedFacts(BaseModel):
    attempts: int  # runs in which the LLM's text for these facts failed
    reason: str


class ExplainCache(BaseModel):
    """Texts already written, and facts the LLM keeps failing on, keyed by the hash of the facts and prompt."""

    texts: dict[str, CachedText] = {}
    failures: dict[str, FailedFacts] = {}


class IndexLeader(BaseModel):
    id: str
    family_color: str
    crest: list[bool]


class ReleaseEntry(BaseModel):
    date: str
    revision: int
    models: int
    # how the #1 spot went this release: the first one stored, kept, taken clearly, or taken inside the tie zone
    outcome: Literal["first", "held", "new_leader", "shared_lead"]
    leader: IndexLeader | None


class ReleaseIndex(BaseModel):
    latest: str | None
    releases: list[ReleaseEntry]


class Store:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.snapshots = root / "snapshots"
        self.derived = root / "derived"
        self.explain_cache = root / "explain-cache.json"

    # --- snapshots ---------------------------------------------------------------------------

    def known_dates(self) -> set[str]:
        if not self.snapshots.exists():
            return set()
        return {p.name for p in self.snapshots.iterdir() if p.is_dir() and DATE_DIR.match(p.name)}

    def revision(self, day: str) -> int:
        base = self.snapshots / day
        if not base.exists():
            return 0
        numbers = [int(m.group(1)) for p in base.iterdir() if p.is_dir() and (m := REVISION_DIR.match(p.name))]
        return max(numbers, default=1)

    def revision_dir(self, day: str, revision: int) -> Path:
        base = self.snapshots / day
        return base if revision == 1 else base / f"r{revision}"

    def latest_dir(self, day: str) -> Path:
        return self.revision_dir(day, self.revision(day))

    def meta(self, day: str) -> SnapshotMeta | None:
        path = self.latest_dir(day) / META_FILE
        return SnapshotMeta.model_validate_json(path.read_text()) if path.exists() else None

    def save_snapshot(
        self,
        day: str,
        staging: Path,
        files: dict[str, FileRecord],
        fetched_at: str,
        warnings: list[str],
    ) -> int:
        """Copy a validated staging folder into the next revision for `day`; returns that revision."""
        revision = self.revision(day) + 1
        target = self.revision_dir(day, revision)
        target.mkdir(parents=True)
        for item in staging.iterdir():
            if item.is_file():
                shutil.copy2(item, target / item.name)
        meta = SnapshotMeta(date=day, revision=revision, fetched_at=fetched_at, files=files, warnings=warnings)
        (target / META_FILE).write_text(meta.model_dump_json(indent=2) + "\n")
        return revision

    def load(self, day: str) -> Release:
        """Reload a stored snapshot. It passed validation when it was saved."""
        return load_release(self.latest_dir(day), day)

    # --- derived output ----------------------------------------------------------------------

    def write_derived(self, derived: DerivedRelease, manifest: Manifest) -> None:
        self.derived.mkdir(parents=True, exist_ok=True)
        (self.derived / f"{derived.date}.json").write_text(derived.model_dump_json(indent=2) + "\n")
        (self.derived / f"{derived.date}.manifest.json").write_text(manifest.model_dump_json(indent=2) + "\n")

    def load_derived(self, day: str) -> tuple[DerivedRelease, Manifest] | None:
        path = self.derived / f"{day}.json"
        if not path.exists():
            return None
        manifest = self.derived / f"{day}.manifest.json"
        return DerivedRelease.model_validate_json(path.read_text()), Manifest.model_validate_json(manifest.read_text())

    def load_explain_cache(self) -> ExplainCache:
        if not self.explain_cache.exists():
            return ExplainCache()
        return ExplainCache.model_validate_json(self.explain_cache.read_text())

    def save_explain_cache(self, cache: ExplainCache) -> None:
        ordered = ExplainCache(
            texts=dict(sorted(cache.texts.items())), failures=dict(sorted(cache.failures.items()))
        )
        self.root.mkdir(parents=True, exist_ok=True)
        self.explain_cache.write_text(ordered.model_dump_json(indent=2) + "\n")

    def write_index(self, entries: list[ReleaseEntry]) -> None:
        ordered = sorted(entries, key=lambda e: e.date)
        index = ReleaseIndex(latest=ordered[-1].date if ordered else None, releases=ordered)
        self.root.mkdir(parents=True, exist_ok=True)
        (self.root / "releases.json").write_text(index.model_dump_json(indent=2) + "\n")


def file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
