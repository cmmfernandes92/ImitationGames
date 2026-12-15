# 15. The archive is the event log

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 27](0027-what-opens-after-an-episode.md) and [ADR 28](0028-social-episodes-are-one-hosted-module-with-kinds.md)

## Context

The legacy draft described the [archive](../../glossary.md#archive) as a store "written by the engine, once", separate from the [event](../../glossary.md#event) store. That would be two copies of the same facts.

## Decision

- There is no second store. The **archive** is the [event log](../../glossary.md#event-log) of [canon](../../glossary.md#canon) [episodes](../../glossary.md#episode), read through the `MatchRecord` [projection](../../glossary.md#projection), plus a full-text index (SQLite FTS5) over it.
- `MatchRecord` excludes private reasoning and [telemetry](../../glossary.md#telemetry).
- Archive tools (`list_matches`, `read_match`, `search_archive`, `my_record_against`) read the [Match](../../glossary.md#match) DB.

## Consequences

- One fact, one home holds for episode records.
- Changing what the archive shows means changing a projection, not migrating data.
