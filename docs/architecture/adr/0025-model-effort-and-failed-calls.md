# 25. Model effort, and what happens when a model call fails

Date: 2026-11-24

## Status

Accepted

Amended by [ADR 26](0026-memory-sessions-use-native-tool-calling.md), for [memory sessions](../../glossary.md#memory-session)

## Context

ADR 17 gives every [seat](../../glossary.md#seat) a [model binding](../../glossary.md#model-binding). Some models, at their default effort, think until they run out of room and never answer, or take minutes to answer; a provider can also be slow or hang. No provider offers a hard thinking budget: effort is the control every provider has. The runner repairs an invalid answer once and then falls back (ADR 8), but a call with no time limit could hold every seat up, and a repair with the same prompt and the same limit tends to fail the same way. The measurements per model are in [`docs/models.md`](../../models.md).

## Decision

- **Effort is set per model, and can be set per seat.** A seat's effort is part of its model binding, snapshotted at [episode](../../glossary.md#episode) start (ADR 17).
- **A model that runs out of room is asked again to finish its answer,** by its provider's adapter.
- **A fallback picks the most neutral answer the rules allow.** Each game says what that is for each [request](../../glossary.md#request).
- **The effort order** is the seat's own, then the model's default, then the run's. Each model's default lives with the list of models a seat can take; it moves to the Casting context when that exists.
- **The retry after running out of room** happens once, inside the adapter, at a lower effort (or with thinking off where low still runs out), with a plain request to fill in the [form](../../glossary.md#form) and the last part of what the model had got to. It never mentions thinking or reasoning (ADR 23). Its usage and cost are added to the first attempt's.
- **Every HTTP attempt has a time limit.** An attempt that runs over fails as a non-fatal error, and the runner's repair and fallback take it from there.
- **Stop reasons use one vocabulary:** `end_turn` for a finished answer, `max_tokens`, and `refusal` (which covers a provider's safety stops). Anything else keeps the provider's own name, prefixed with it.
- **Planned, not built: effort per request kind.** A game may lower the effort for cheap requests; a request kind only ever lowers a seat's effort. Before it is built, test whether a changing effort breaks a provider's prompt cache.

## Consequences

- A stuck model costs at most two attempts within the time limit, never an open-ended wait.
- [Matches](../../glossary.md#match) with different efforts are comparable only with that in mind; effort is on every binding and model call.
- Each adapter repeats the retry and the time limit on its own, since adapters share no code (ADR 21).
- A failed call never decides an [outcome](../../glossary.md#outcome) on its own where the rules allow a neutral answer.
