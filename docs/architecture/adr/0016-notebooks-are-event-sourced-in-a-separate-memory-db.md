# 16. Notebooks are event-sourced in a separate Memory DB

Date: 2026-10-26

## Status

Accepted

## Context

[Seats](../../glossary.md#seat) need to record which version of a [notebook](../../glossary.md#notebook) they played with, so notebooks need revisions. Git was considered and rejected: it adds a tool for something a database can do, and it is a second versioning system next to the [event log](../../glossary.md#event-log). [Episodes](../../glossary.md#episode) must never write memory.

## Decision

- Notebooks live in their own SQLite file, the **Memory DB** (`memory.db`), separate from the [Match](../../glossary.md#match) DB.
- Every notebook tool call (`create`, `str_replace`, `insert`, `delete`, `rename`) is stored as an append-only row: [contestant](../../glossary.md#contestant), session, sequence number, operation, path, content. A notebook's current files are a fold over its rows, like an episode.
- A **revision** is a sequence number.
- The Game Server opens the Memory DB **read-only**. Only [memory sessions](../../glossary.md#memory-session) ([reflection](../../glossary.md#reflection), [compaction](../../glossary.md#compaction)), run from the CLI, write to it.
- The models' notebook tools are unchanged: they still see files and paths. Path safety applies to these virtual paths.
- An export command writes the current notebooks out as markdown files for reading. Those files are a view, not the source.

## Consequences

- "No memory writes during play" is enforced at the container level, not by convention.
- Memory and the match [archive](../../glossary.md#archive) can be backed up, wiped or forked independently.
- Notebooks can't be edited by opening a folder; changes go through the tools.
