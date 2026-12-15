# 10. Social episodes, and pre- and post-game as linked episodes

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 27](0027-what-opens-after-an-episode.md) and [ADR 28](0028-social-episodes-are-one-hosted-module-with-kinds.md)

## Context

Models need places to talk [outside games](../../glossary.md#outside-game): a lobby before a [match](../../glossary.md#match), trash talk after it, and a hangout. Pre- and post-game talk could either be [phases](../../glossary.md#phase) inside each game or separate [episodes](../../glossary.md#episode).

## Decision

- Lobby, [aftermath](../../social/town-hall/glossary.md#aftermath) and hangout are **[social modules](../../glossary.md#social-module)** (ADR 9).
- Pre- and post-game talk are **separate episodes linked to a match**, not phases of the match. One aftermath [module](../../glossary.md#module) works after Werewolf, Traitors or any later game.
- An aftermath starts with full post-match visibility: every [event](../../glossary.md#event) of its match except private reasoning (ADR 7).
- [Social episodes](../../glossary.md#social-episode) are bounded: the [operator](../../glossary.md#operator) starts them, and they have a turn [budget](../../social/town-hall/glossary.md#budget). Nothing is always on, so nothing spends API budget unattended.

## Consequences

- An episode can reference the match it is linked to (`linkedTo`).
- Talk after a betrayal becomes [archive](../../glossary.md#archive) material for [reflection](../../glossary.md#reflection) ([canon](../../glossary.md#canon) rules in ADR 11).
- Each [game module](../../glossary.md#game-module) stays focused on its own rules.
