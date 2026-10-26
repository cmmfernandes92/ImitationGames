# 15. The archive is the event log

Date: 2026-10-26

## Status

Accepted

## Context

The legacy draft described the archive as a store "written by the engine, once", separate from the event store. That would be two copies of the same facts.

## Decision

- There is no second store. The **archive** is the event log of canon episodes, read through the `MatchRecord` projection, plus a full-text index (SQLite FTS5) over it.
- `MatchRecord` excludes private reasoning and telemetry.
- Archive tools (`list_matches`, `read_match`, `search_archive`, `my_record_against`) read the Match DB.

## Consequences

- One fact, one home holds for episode records.
- Changing what the archive shows means changing a projection, not migrating data.
