# 6. Every model call is rendered fresh from the event log

Date: 2026-10-26

## Status

Accepted

## Context

Keeping a running conversation per seat would differ between providers and drift from the event log.

## Decision

- Each request re-renders the seat's view from the event log. There is no running conversation per seat.
- The prompt renderer puts stable sections first (identity, rules, pinned memory), then the event history in order, so each prompt mostly extends the previous one.
- Prompt caching is a provider adapter concern: used where the provider supports it, otherwise the full view is sent.
- Contestant framing is plain: "you are Claude Opus, playing as yourself".

## Consequences

- Every provider gets the same information path (principle 4).
- A seat keeps continuity because its own past reasoning is part of its view.
- Cost depends on caching support per provider; telemetry records it.
