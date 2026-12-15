# 19. Containers

Date: 2026-10-26

## Status

Accepted

## Context

The system runs locally on one machine. It needs a place for live [episodes](../../glossary.md#episode), a way to run headless batches and [memory sessions](../../glossary.md#memory-session), a browser client, and storage for [events](../../glossary.md#event), memory and analytics. The structure itself lives in `docs/workspace.dsl`; this ADR records why it has that shape.

## Decision

- **Game Server** (Node): runs live episodes and [playtests](../../glossary.md#playtest), [hosts](../../glossary.md#host) the WebSocket with a [seat](../../glossary.md#seat) channel and a host channel, serves the built client.
- **CLI** (Node): headless episodes, [playtest batches](../../glossary.md#playtest-batch), [reflection](../../glossary.md#reflection) and [compaction](../../glossary.md#compaction), analytics export, [notebook](../../glossary.md#notebook) export.
- **Web Client** (browser, Three.js): the [village](../../games/werewolf/glossary.md#village) scene and UI.
- **Analytics Workbench** (DuckDB, Python notebooks): analysis and balance reports.
- **[Match](../../glossary.md#match) DB** (SQLite, WAL): [event logs](../../glossary.md#event-log), [telemetry](../../glossary.md#telemetry), episodes, [contestants](../../glossary.md#contestant), full-text index.
- **Memory DB** (SQLite): notebook edits, revisions, memory sessions (ADR 16).
- **Analytics Store** (Parquet): fact and dimension tables.
- The Game Server and CLI share the core code; they are two runnable containers with their own composition roots.
- Only the CLI writes to the Memory DB.
- Txt match logs are a derived output, not a container. The Vite dev server exists only during development and is not a container.

## Consequences

- The Game Server and CLI both write to the Match DB. WAL allows one writer at a time, which is fine as long as a live episode and a batch don't run at the same [moment](../../glossary.md#moment). If that ever matters, the CLI can submit episodes to the server instead of writing directly.
- The four model providers appear as separate external systems at level 1 and may be grouped at level 2 for readability.
