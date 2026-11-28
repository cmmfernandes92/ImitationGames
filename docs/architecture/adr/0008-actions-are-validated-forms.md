# 8. Actions are validated forms

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 23](0023-no-reasoning-field-thinking-stays-in-the-logs.md)

## Context

The prototype parsed names out of free-text replies, which broke often and produced no structured data for analysis.

## Decision

- Every [request](../../glossary.md#request) kind has a schema (Zod), which each provider adapter turns into its provider's tool or structured-output format.
- Replies are validated before the [module](../../glossary.md#module) sees them. An invalid reply gets one repair attempt, then a logged fallback.
- An [action](../../glossary.md#action) has up to three kinds of text, each with its own audience: **reasoning** (that [seat](../../glossary.md#seat) only), **aside** (spectator only), **text** (everyone).
- [Speech](../../games/werewolf/glossary.md#speech) carries a required [form](../../glossary.md#form) alongside its text (for Werewolf: intent, accusing, mentions, claimed [role](../../games/werewolf/glossary.md#role)). [Players](../../glossary.md#player) only ever see each other's text; form fields are for analysis and the [floor](../../glossary.md#floor).
- A form that contradicts its own text is accepted and flagged in [telemetry](../../glossary.md#telemetry), because the mismatch is data.
- `mentions` is shared by every module's [utterances](../../glossary.md#utterance) (ADR 13); other speech fields are module-specific.
- Every list of options is shuffled per seat and per request with the seeded RNG, against position bias.

## Consequences

- Analytics gets structured facts without parsing prose.
- Each module defines its own form fields beyond the shared ones.
