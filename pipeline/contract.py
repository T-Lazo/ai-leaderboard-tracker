"""Files that tie the site to the pipeline: the JSON Schema its types are generated from, and the parity cases.

    python -m pipeline.contract           rewrite both files
    python -m pipeline.contract --check   fail if either is out of date (CI)

The parity cases hold Python's ranking for every preset on the fixtures; the site's tests must reproduce them.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from pydantic import BaseModel
from pydantic.json_schema import models_json_schema

from .config import Config, load_config
from .release import load_release
from .rules import Standing, compute_release, preset_standings
from .store import DerivedRelease, Manifest, ReleaseIndex

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_FILE = ROOT / "site" / "src" / "generated" / "pipeline.schema.json"
PARITY_FILE = ROOT / "site" / "src" / "generated" / "parity.json"
FIXTURES = ROOT / "tests" / "fixtures"


def schema() -> dict[str, Any]:
    _, definitions = models_json_schema(
        [
            (DerivedRelease, "serialization"),
            (ReleaseIndex, "serialization"),
            (Manifest, "serialization"),
            (Config, "validation"),
            (Standing, "serialization"),
        ],
        title="Pipeline",
    )
    cleaned: dict[str, Any] = _without_field_titles(definitions)
    return cleaned


def _without_field_titles(node: Any) -> Any:
    """Drop pydantic's per-field titles, which would otherwise become noisy type aliases in TypeScript."""
    if isinstance(node, dict):
        return {k: _without_field_titles(v) for k, v in node.items() if not (k == "title" and isinstance(v, str))}
    if isinstance(node, list):
        return [_without_field_titles(v) for v in node]
    return node


class ParityCase(BaseModel):
    date: str
    view: dict[str, Any]
    expected: dict[str, list[Standing]]


def parity_cases(config: Config) -> list[ParityCase]:
    oct25 = load_release(FIXTURES / "20261025", "20261025")
    nov06 = load_release(FIXTURES / "20261106", "20261106", previous=oct25)
    cases = []
    for release, previous in ((oct25, None), (nov06, oct25)):
        view = compute_release(release, config, previous)
        cases.append(
            ParityCase(
                date=release.date,
                view=view.model_dump(
                    mode="json", include={"categories": True, "models": {"__all__": {"id", "scores", "cost_per_task"}}}
                ),
                expected={p.id: preset_standings(release, config, p.id) for p in config.presets},
            )
        )
    return cases


def render() -> dict[Path, str]:
    cases = [c.model_dump(mode="json") for c in parity_cases(load_config())]
    return {
        SCHEMA_FILE: json.dumps(schema(), indent=2) + "\n",
        PARITY_FILE: json.dumps(cases, indent=1) + "\n",
    }


def stale_files() -> list[Path]:
    return [path for path, text in render().items() if not path.exists() or path.read_text() != text]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline.contract", description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="fail if a file is out of date instead of writing it")
    args = parser.parse_args(argv)

    if args.check:
        stale = stale_files()
        for path in stale:
            print(f"out of date: {path.relative_to(ROOT)} (run: uv run python -m pipeline.contract)")
        return 1 if stale else 0

    for path, text in render().items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        print(f"wrote {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
