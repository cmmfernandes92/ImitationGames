# 5. Visibility is per event, through an audience

Date: 2026-10-26

## Status

Accepted

## Context

Several consumers read the same episode: each seat's prompts, the screen when Carlos plays, the screen when he spectates, the txt log, the archive, analytics. Each may see a different subset. Stripping fields out of objects later is fragile.

## Decision

- Every event carries an **audience**: which seats may see it during play, and whether the spectator does.
- Visibility is per event, never per field. When parts of a fact have different audiences, the fact is split into several events (a public `death` and a wolves-only `wolf_choice`; an action's reasoning, aside and text as separate events).
- Each consumer reads through its own **projection**: `SeatView`, `SpectatorView`, `MatchRecord`, `MatchLog`, `AnalyticsExporter`. Adding a consumer means adding a projection; phases never change.
- **Telemetry** (prompts, raw replies, tokens, cost, latency, retries, validation results) is a separate stream, linked to events by `requestId`. It never enters the event log.
- After an episode ends, every event becomes visible to every contestant except private reasoning (ADR 7).
- The screen is the stream: when Carlos plays it shows his seat's view, when he spectates the spectator view. There is no separate stream feed.

## Consequences

- No projection ever has to censor part of an object.
- Every projection gets a leak test against what it must never see.
