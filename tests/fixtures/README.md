# Test fixtures

Frozen copies of LiveBench release files, used as known inputs for the tests. Never edit them by hand; add a new folder instead.

| Folder | What it is | Fetched |
|---|---|---|
| `20261025/` | Release 2026-10-25. **No `llm_time.csv`**: LiveBench returned 404 for it, so this fixture also covers the "optional file missing" case. | 2026-12-02 |
| `20261106/` | Release 2026-11-06 as first seen: **41 models**. `table.csv`, `cost.csv`, `llm_time.csv`, `breakdown.json` are the 2026-11-27 downloads; `categories.json` and `notes.json` were not saved then and are copied from `r2/`. | 2026-11-27 (+ 2026-12-02) |
| `20261106/r2/` | The same release after LiveBench **edited it in place** on 2026-12-02 (01:51 GMT): **42 models**, adding `ergo-1.0`; `breakdown.json` and `llm_time.csv` also changed. A real example of an in-place edit. | 2026-12-02 |
