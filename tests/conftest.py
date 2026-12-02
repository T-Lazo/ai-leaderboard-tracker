from pathlib import Path

import pytest

from pipeline.config import Config, load_config
from pipeline.release import Release, load_release
from pipeline.rules import ReleaseView, compute_release

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="session")
def config() -> Config:
    return load_config()


@pytest.fixture(scope="session")
def oct25() -> Release:
    return load_release(FIXTURES / "20261025", "20261025")


@pytest.fixture(scope="session")
def nov06(oct25: Release) -> Release:
    """Release 20261106 as first seen (41 models)."""
    return load_release(FIXTURES / "20261106", "20261106", previous=oct25)


@pytest.fixture(scope="session")
def nov06_r2(oct25: Release) -> Release:
    """Release 20261106 after LiveBench's in-place edit on 2026-12-02 (42 models)."""
    return load_release(FIXTURES / "20261106" / "r2", "20261106", previous=oct25)


@pytest.fixture(scope="session")
def oct25_view(oct25: Release, config: Config) -> ReleaseView:
    return compute_release(oct25, config)


@pytest.fixture(scope="session")
def nov06_view(nov06: Release, oct25: Release, config: Config) -> ReleaseView:
    return compute_release(nov06, config, previous=oct25)
