"""HTTP access to livebench.ai's public data files.

Catch: livebench.ai answers unknown paths with an HTML page, so a file only counts as present when it
returns 200 *and* is not HTML. Transient errors (network, 5xx, 429) are retried with backoff.
"""

import hashlib
import time
from collections.abc import Callable

import httpx
from pydantic import BaseModel

BASE_URL = "https://livebench.ai"
REQUIRED_FILES = ("table.csv", "categories.json")
OPTIONAL_FILES = ("cost.csv", "llm_time.csv", "breakdown.json", "notes.json")
ALL_FILES = REQUIRED_FILES + OPTIONAL_FILES
USER_AGENT = "ai-arena-pipeline/0.1 (+static mirror of LiveBench results)"
RETRIES = 3


class FetchFailed(Exception):
    pass


class FileRecord(BaseModel):
    url: str
    present: bool
    etag: str | None = None
    last_modified: str | None = None
    sha256: str | None = None
    bytes: int | None = None


def make_client(transport: httpx.BaseTransport | None = None) -> httpx.Client:
    return httpx.Client(
        base_url=BASE_URL,
        headers={"User-Agent": USER_AGENT},
        timeout=30.0,
        follow_redirects=True,
        transport=transport,
    )


def file_url(date: str, name: str) -> str:
    return f"/data/{date}/{name}"


def request(
    client: httpx.Client,
    method: str,
    url: str,
    sleep: Callable[[float], None] = time.sleep,
) -> httpx.Response:
    """Send one request, retrying transient failures; raises FetchFailed when retries run out."""
    last_error = ""
    for attempt in range(RETRIES + 1):
        try:
            response = client.request(method, url)
        except httpx.TransportError as error:
            last_error = f"{error.__class__.__name__}: {error}"
        else:
            if response.status_code < 500 and response.status_code != 429:
                return response
            last_error = f"HTTP {response.status_code}"
        if attempt < RETRIES:
            sleep(2**attempt)
    raise FetchFailed(f"{method} {url} failed after {RETRIES + 1} attempts ({last_error})")


def is_data_file(response: httpx.Response) -> bool:
    return response.status_code == 200 and "text/html" not in response.headers.get("content-type", "")


def head_record(client: httpx.Client, date: str, name: str, sleep: Callable[[float], None] = time.sleep) -> FileRecord:
    """What the server currently reports for a file, without downloading it."""
    url = file_url(date, name)
    response = request(client, "HEAD", url, sleep)
    if not is_data_file(response):
        return FileRecord(url=BASE_URL + url, present=False)
    return FileRecord(
        url=BASE_URL + url,
        present=True,
        etag=response.headers.get("etag"),
        last_modified=response.headers.get("last-modified"),
    )


def download(
    client: httpx.Client,
    date: str,
    name: str,
    sleep: Callable[[float], None] = time.sleep,
) -> tuple[FileRecord, bytes | None]:
    url = file_url(date, name)
    response = request(client, "GET", url, sleep)
    if not is_data_file(response):
        return FileRecord(url=BASE_URL + url, present=False), None
    body = response.content
    record = FileRecord(
        url=BASE_URL + url,
        present=True,
        etag=response.headers.get("etag"),
        last_modified=response.headers.get("last-modified"),
        sha256=hashlib.sha256(body).hexdigest(),
        bytes=len(body),
    )
    return record, body
