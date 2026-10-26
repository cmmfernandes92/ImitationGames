# 22. Walking skeleton scope and defaults

Date: 2026-10-26

## Status

Accepted

## Context

The first milestone must prove the architecture end to end without spending anything on model calls.

## Decision

- **In:**
  - Werewolf v1 (ADR 21) with its ending check, the fold and async phases.
  - 8 scripted agents giving random valid answers, with placeholder reasoning, asides and text.
  - The episode runner, the seeded RNG, and the SQLite event store (one `events` table: envelope columns plus a JSON payload).
  - The floor contract with the bid policy, driven by scripted bids.
  - `SeatView`, `SpectatorView` and a txt log written by `MatchLog`.
  - A WebSocket server and a plain web page that lists events as they arrive, only to prove the WebSocket works.
  - The dependency rules (ADR 2) in CI.
  - Tests: the ending check and vote tally, phase tests, a property test over many scripted matches, projection leak tests.
- **Out:** real providers, the human agent, the host channel, social modules, memory and the Memory DB, analytics, Three.js, model bids, round notes, resume.
- **Done when:** one CLI command plays a whole match in seconds; the same seed gives an identical event log; the txt log reads like a game; the page shows events live; the leak tests pass.
- **Next:** the same match with Anthropic models in every seat, using forced tool use or the provider's structured-output mode.
- **Defaults, not deliberated:** Node, npm workspaces, Vitest, Zod, better-sqlite3, Vite as the client bundler, dependency-cruiser.

## Consequences

- The skeleton uses the terms from ADR 9 (episode, module, `checkEnd`) from its first line of code.
