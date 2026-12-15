# 21. The model port, prompt kits and structured answers

Date: 2026-11-15

## Status

Accepted

Amended by [ADR 26](0026-memory-sessions-use-native-tool-calling.md), for [memory sessions](../../glossary.md#memory-session)

## Context

Until now only scripted [agents](../../glossary.md#agent) played. Real models need a way in that doesn't tie the engine to one provider, a way for a game to supply its prompt text, answers the engine can check, and a way to stop a run that costs too much or can't succeed.

## Decision

- **One provider-neutral model port.** The engine asks for a model call in one shape (system text, user text, an answer schema, a token limit, an abort signal) and gets back text, a stop reason, usage, cost and latency. Each provider has its own adapter.
- **Adapters share no code.** Each provider's adapter stands alone, even where two providers' APIs look alike today, so a change at one provider can't break another.
- **An adapter refuses a model it has no price for,** because the [spend cap](../../glossary.md#spend-cap) can't work without one.
- **A game supplies its prompt text through a [prompt kit](../../glossary.md#prompt-kit),** kept outside the [module](../../glossary.md#module) contract (ADR 9). The core's prompt renderer owns the layout and the framing.
- **Prompts are laid out to be cached:** the fixed part first (framing, rules, pinned notes), then the [seat](../../glossary.md#seat)'s log, append-only, then the [request](../../glossary.md#request). Earlier text never changes, so each prompt starts with the previous one.
- **Answers are JSON-schema structured output, not forced tool use,** and one answer schema serves the whole [episode](../../glossary.md#episode), because a changing schema breaks providers' caches. The module's Zod schema stays the authority (ADR 8).
- **A run can be stopped from outside.** An abort ends the episode as `aborted`, never as a game [outcome](../../glossary.md#outcome). The spend cap and errors that would fail every later call (a rejected key, an empty balance, a malformed request) use it.
- **[Telemetry](../../glossary.md#telemetry) is stored apart from the [events](../../glossary.md#event)**, in the [Match](../../glossary.md#match) DB, linked by `requestId`.

## Consequences

- Adding a provider means one adapter; adding a game's AI play means one prompt kit.
- Adapters repeat some code on purpose.
- [Casting consent](../../glossary.md#casting-consent) (ADR 18) is not checked yet. It must be recorded and checked before any [canon](../../glossary.md#canon) episode.
