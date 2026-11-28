# 7. Private reasoning stays private

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 23](0023-no-reasoning-field-thinking-stays-in-the-logs.md)

## Context

Each [action](../../glossary.md#action) can include free-text reasoning. Its value depends on the model trusting what the prompt says about who reads it.

## Decision

- A [seat](../../glossary.md#seat)'s reasoning is seen during play only by that seat, in its later prompts.
- No other [contestant](../../glossary.md#contestant) ever reads it: not during play, not after the [episode](../../glossary.md#episode), not through the [archive](../../glossary.md#archive) or memory tools.
- Developers and analysts can read it.
- Prompts state exactly this (principle 7).

## Consequences

- `MatchRecord` and every contestant-facing [projection](../../glossary.md#projection) exclude reasoning, even after the episode ends.
- Analytics and debugging tools can include it.
