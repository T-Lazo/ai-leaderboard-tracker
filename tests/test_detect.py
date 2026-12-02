"""Release detection: both discovery methods work alone, and in-place edits are noticed."""

from datetime import date

from pipeline.detect import bundle_dates, detect, find_new_releases, probe_dates, was_edited
from pipeline.fakesite import FakeLiveBench
from pipeline.livebench import ALL_FILES, FileRecord, head_record, make_client

from .conftest import FIXTURES

TODAY = date(2026, 12, 2)


def no_sleep(_: float) -> None:
    pass


def site(bundle: bool = True) -> FakeLiveBench:
    return FakeLiveBench({"20261025": FIXTURES / "20261025", "20261106": FIXTURES / "20261106"}, bundle=bundle)


def test_probe_starts_the_day_after_the_newest_known_release() -> None:
    days = probe_dates({"20261025", "20261106"}, TODAY)
    assert days[0] == "20261107" and days[-1] == "20261202"


def test_probe_window_is_capped_when_nothing_is_known() -> None:
    days = probe_dates(set(), TODAY)
    assert len(days) == 61 and days[0] == "20261003"


def test_bundle_scan_reads_release_dates() -> None:
    with make_client(site().transport()) as client:
        assert bundle_dates(client, no_sleep) == ["20261025", "20261106"]


def test_probing_alone_finds_a_new_release() -> None:
    with make_client(site(bundle=False).transport()) as client:
        assert find_new_releases(client, {"20261025"}, TODAY, no_sleep) == ["20261106"]


def test_bundle_alone_finds_releases_outside_the_probe_window() -> None:
    far_future = date(2027, 6, 1)  # both releases are older than the 60-day probe window
    with make_client(site().transport()) as client:
        assert find_new_releases(client, set(), far_future, no_sleep) == ["20261025", "20261106"]


def stored_records(fake: FakeLiveBench, day: str) -> dict[str, FileRecord]:
    with make_client(fake.transport()) as client:
        return {name: head_record(client, day, name, no_sleep) for name in ALL_FILES}


def test_unchanged_release_is_not_an_edit() -> None:
    fake = site()
    stored = stored_records(fake, "20261106")
    with make_client(fake.transport()) as client:
        assert not was_edited(client, "20261106", stored, no_sleep)


def test_in_place_edit_is_detected() -> None:
    fake = site()
    stored = stored_records(fake, "20261106")
    fake.releases["20261106"] = FIXTURES / "20261106" / "r2"
    with make_client(fake.transport()) as client:
        detection = detect(client, {"20261025", "20261106"}, stored, TODAY, no_sleep)
    assert detection.edited_date == "20261106" and detection.new_dates == []


def test_nothing_new() -> None:
    fake = site()
    stored = stored_records(fake, "20261106")
    with make_client(fake.transport()) as client:
        assert detect(client, {"20261025", "20261106"}, stored, TODAY, no_sleep).nothing
