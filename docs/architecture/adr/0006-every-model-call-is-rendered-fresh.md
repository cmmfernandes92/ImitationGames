# 6. Every model call is rendered fresh from the event log

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 26](0026-memory-sessions-use-native-tool-calling.md), for [memory sessions](../../glossary.md#memory-session), and [ADR 30](0030-outside-games-are-played-from-the-screen-through-a-harness.md), for [outside games](../../glossary.md#outside-game)

## Context

Keeping a running [conversation](../../glossary.md#conversation) per [seat](../../glossary.md#seat) would differ between providers and drift from the [event log](../../glossary.md#event-log).

## Decision

- Each [request](../../glossary.md#request) re-renders the seat's view from the event log. There is no running conversation per seat.
- The prompt renderer puts stable sections first (identity, rules, [pinned memory](../../glossary.md#pinned-memory)), then the [event](../../glossary.md#event) history in order, so each prompt mostly extends the previous one.
- Prompt caching is a provider adapter concern: used where the provider supports it, otherwise the full view is sent.
- [Contestant](../../glossary.md#contestant) framing is plain: "you are Claude Opus, playing as yourself".

## Consequences

- Every provider gets the same information path (principle 4).
- A seat keeps continuity because its own past reasoning is part of its view.
- Cost depends on caching support per provider; [telemetry](../../glossary.md#telemetry) records it.
