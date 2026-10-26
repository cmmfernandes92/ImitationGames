# 4. Phases are async functions

Date: 2026-10-26

## Status

Accepted

## Context

A phase has to ask agents, wait for their answers and emit events. Generators would allow pausing and step-through debugging, but cost readability.

## Decision

- A phase is an async function receiving a context with `state()`, `ask(seat, request)`, `emit(event, audience)`, the seeded `rng` and the `limits`.
- A generator style, where the phase yields requests and the runner answers them, may come later behind the same interface if pausing or step-through debugging needs it.

## Consequences

- Phases read like the game's rules.
- Pausing a phase mid-way is not possible in version 1.
