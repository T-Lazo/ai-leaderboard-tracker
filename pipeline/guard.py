"""Refuses an automated commit that touches anything outside data/.

Usage: `python -m pipeline.guard` in the repo; reads `git status` and exits 1 listing any offending paths.
The scheduled update may only ever change data, never code, config or workflows.
"""

import subprocess
import sys

ALLOWED_PREFIX = "data/"


def paths_outside(porcelain: str, allowed_prefix: str = ALLOWED_PREFIX) -> list[str]:
    """Paths from `git status --porcelain=v1 -uall` output that aren't under `allowed_prefix`."""
    offending = []
    for line in porcelain.splitlines():
        if len(line) < 4:
            continue
        for path in line[3:].split(" -> "):  # a rename lists both the old and the new path
            path = path.strip().strip('"')
            if not path.startswith(allowed_prefix):
                offending.append(path)
    return offending


def main() -> int:
    porcelain = subprocess.run(
        ["git", "status", "--porcelain=v1", "-uall"], capture_output=True, text=True, check=True
    ).stdout
    offending = paths_outside(porcelain)
    if offending:
        print("Refusing to commit: the update changed files outside data/:", *offending, sep="\n- ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
