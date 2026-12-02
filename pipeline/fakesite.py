"""An offline stand-in for livebench.ai, used by `--dry-run` and the tests.

Serves release folders at /data/<date>/<file>, a home page that links a JS bundle listing the release
dates, and (like the real site) an HTML 404 page for anything else. No network is used.
"""

import hashlib
from email.utils import format_datetime
from datetime import datetime, timezone
from pathlib import Path

import httpx

BUNDLE_PATH = "/static/js/main.0a1b2c3d.js"
NOT_FOUND = b"<!DOCTYPE html><html><body>404 Not Found</body></html>"
CONTENT_TYPES = {".csv": "text/csv; charset=utf-8", ".json": "application/json"}


class FakeLiveBench:
    def __init__(self, releases: dict[str, Path], bundle: bool = True) -> None:
        self.releases = dict(releases)
        self.bundle = bundle
        self.failures: dict[str, list[int]] = {}  # path -> status codes to return before succeeding
        self.requests: list[tuple[str, str]] = []

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self._handle)

    def _handle(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        self.requests.append((request.method, path))
        queued = self.failures.get(path)
        if queued:
            return httpx.Response(queued.pop(0), content=b"")

        status, headers, body = self._resolve(path)
        return httpx.Response(status, headers=headers, content=b"" if request.method == "HEAD" else body)

    def _resolve(self, path: str) -> tuple[int, dict[str, str], bytes]:
        html = {"content-type": "text/html; charset=utf-8"}
        if path == "/":
            link = f'<script defer src="{BUNDLE_PATH.lstrip("/")}"></script>' if self.bundle else ""
            return 200, html, f"<!doctype html><html><head>{link}</head></html>".encode()
        if path == BUNDLE_PATH and self.bundle:
            dates = ",".join(f'"{d}"' for d in sorted(self.releases))
            return 200, {"content-type": "application/javascript"}, f"var releases=[{dates}];".encode()

        parts = path.strip("/").split("/")
        if len(parts) == 3 and parts[0] == "data" and parts[1] in self.releases:
            file = self.releases[parts[1]] / parts[2]
            if file.is_file():
                body = file.read_bytes()
                return 200, self._file_headers(file, body), body
        return 404, html, NOT_FOUND

    @staticmethod
    def _file_headers(file: Path, body: bytes) -> dict[str, str]:
        modified = datetime.fromtimestamp(file.stat().st_mtime, tz=timezone.utc)
        return {
            "content-type": CONTENT_TYPES.get(file.suffix, "application/octet-stream"),
            "etag": '"' + hashlib.sha256(body).hexdigest()[:16] + '"',
            "last-modified": format_datetime(modified, usegmt=True),
        }
