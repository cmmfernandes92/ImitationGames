# 17. Seats snapshot the model binding and notebook revision

Date: 2026-10-26

## Status

Accepted

## Context

A [contestant](../../glossary.md#contestant)'s model version changes over time (ADR 18), and so does its [notebook](../../glossary.md#notebook) (ADR 16). Without recording which ones an [episode](../../glossary.md#episode) used, episodes can't be reproduced and "does memory help?" can't be answered.

## Decision

- At episode start, each AI [seat](../../glossary.md#seat) records the **[model binding](../../glossary.md#model-binding)** that answered for it and the **[notebook revision](../../glossary.md#notebook-revision)** whose [pinned memory](../../glossary.md#pinned-memory) was loaded.

## Consequences

- [Re-runs](../../glossary.md#re-run) and analysis know exactly which model and which memory played.
- Analytics can compare performance before and after [reflections](../../glossary.md#reflection), and across model versions of the same contestant.
