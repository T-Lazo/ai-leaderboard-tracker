"""Finds LiveBench releases we don't have yet, and in-place edits to the latest one we do have.

Two independent ways to find new releases, so either can break without stopping updates:
- probing: ask for /data/<day>/table.csv for each day since the last known release;
- bundle scan: read the release dates hard-coded in livebench.ai's JavaScript bundle.
Every candidate is confirmed by checking its table.csv actually exists.
"""

import re
import time
from collections.abc import Callable, Iterable
from datetime import date, datetime, timedelta

import httpx
from pydantic import BaseModel

from .livebench import ALL_FILES, FileRecord, file_url, head_record, is_data_file, request

PROBE_WINDOW_DAYS = 60
BUNDLE_PATTERN = re.compile(r"static/js/main\.[0-9a-f]+\.js")
DATE_PATTERN = re.compile(r'"(20\d{6})"')


class Detection(BaseModel):
    new_dates: list[str] = []
    edited_date: str | None = None

    @property
    def nothing(self) -> bool:
        return not self.new_dates and self.edited_date is None


def parse_date(text: str) -> date | None:
    try:
        return datetime.strptime(text, "%Y%m%d").date()
    except ValueError:
        return None


def probe_dates(known: Iterable[str], today: date) -> list[str]:
    """Days worth probing: after the newest known release, at most PROBE_WINDOW_DAYS back."""
    start = today - timedelta(days=PROBE_WINDOW_DAYS)
    parsed = [d for d in (parse_date(k) for k in known) if d is not None]
    if parsed:
        start = max(start, max(parsed) + timedelta(days=1))
    days = (today - start).days
    return [(start + timedelta(days=i)).strftime("%Y%m%d") for i in range(days + 1)]


def bundle_dates(client: httpx.Client, sleep: Callable[[float], None] = time.sleep) -> list[str]:
    """Release dates found in the site's JS bundle; empty (not an error) if the bundle can't be read."""
    page = request(client, "GET", "/", sleep)
    match = BUNDLE_PATTERN.search(page.text) if page.status_code == 200 else None
    if not match:
        return []
    bundle = request(client, "GET", "/" + match.group(0), sleep)
    if bundle.status_code != 200:
        return []
    return sorted({d for d in DATE_PATTERN.findall(bundle.text) if parse_date(d)})


def table_exists(client: httpx.Client, day: str, sleep: Callable[[float], None] = time.sleep) -> bool:
    return is_data_file(request(client, "HEAD", file_url(day, "table.csv"), sleep))


def find_new_releases(
    client: httpx.Client,
    known: set[str],
    today: date,
    sleep: Callable[[float], None] = time.sleep,
) -> list[str]:
    from_bundle = set(bundle_dates(client, sleep))
    candidates = (set(probe_dates(known, today)) | from_bundle) - known
    today_text = today.strftime("%Y%m%d")
    return sorted(d for d in candidates if d <= today_text and table_exists(client, d, sleep))


def was_edited(
    client: httpx.Client,
    day: str,
    stored: dict[str, FileRecord],
    sleep: Callable[[float], None] = time.sleep,
) -> bool:
    """True if any file of `day` appeared, disappeared or changed version since it was stored."""
    for name in ALL_FILES:
        now = head_record(client, day, name, sleep)
        before = stored.get(name)
        if now.present != (before is not None and before.present):
            return True
        if now.present and before is not None and _version(now) != _version(before):
            return True
    return False


def _version(record: FileRecord) -> tuple[str | None, str | None]:
    return record.etag, record.last_modified


def detect(
    client: httpx.Client,
    known: set[str],
    latest_files: dict[str, FileRecord] | None,
    today: date,
    sleep: Callable[[float], None] = time.sleep,
) -> Detection:
    new = find_new_releases(client, known, today, sleep)
    edited = None
    if known and latest_files is not None:
        latest = max(known)
        if was_edited(client, latest, latest_files, sleep):
            edited = latest
    return Detection(new_dates=new, edited_date=edited)
