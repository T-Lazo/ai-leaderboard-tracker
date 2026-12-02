"""HTTP client: retries, giving up loudly, and telling real data files from HTML pages."""

import httpx
import pytest

from pipeline.fakesite import FakeLiveBench
from pipeline.livebench import FetchFailed, download, head_record, make_client, request

from .conftest import FIXTURES


def no_sleep(_: float) -> None:
    pass


@pytest.fixture
def site() -> FakeLiveBench:
    return FakeLiveBench({"20261106": FIXTURES / "20261106"})


def test_retries_transient_errors_then_succeeds(site: FakeLiveBench) -> None:
    site.failures["/data/20261106/table.csv"] = [503, 429]
    with make_client(site.transport()) as client:
        response = request(client, "GET", "/data/20261106/table.csv", no_sleep)
    assert response.status_code == 200
    assert site.requests.count(("GET", "/data/20261106/table.csv")) == 3


def test_gives_up_loudly_after_retries(site: FakeLiveBench) -> None:
    site.failures["/data/20261106/table.csv"] = [503] * 10
    with make_client(site.transport()) as client, pytest.raises(FetchFailed, match="503"):
        request(client, "GET", "/data/20261106/table.csv", no_sleep)


def test_network_errors_are_retried() -> None:
    calls = 0

    def flaky(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectError("boom", request=request)
        return httpx.Response(200, content=b"ok")

    with make_client(httpx.MockTransport(flaky)) as client:
        assert request(client, "GET", "/", no_sleep).status_code == 200
    assert calls == 2


def test_download_records_hash_and_size(site: FakeLiveBench) -> None:
    with make_client(site.transport()) as client:
        record, body = download(client, "20261106", "table.csv", no_sleep)
    assert body is not None and record.present
    assert record.bytes == len(body) and record.sha256 and record.etag


def test_missing_file_is_absent_not_an_error(site: FakeLiveBench) -> None:
    with make_client(site.transport()) as client:
        record, body = download(client, "20261106", "nope.csv", no_sleep)
    assert body is None and not record.present


def test_html_page_with_status_200_is_not_a_data_file() -> None:
    def spa_fallback(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "text/html"}, content=b"<!doctype html>")

    with make_client(httpx.MockTransport(spa_fallback)) as client:
        assert not head_record(client, "20990101", "table.csv", no_sleep).present
