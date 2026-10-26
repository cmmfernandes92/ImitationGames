# 10. Social episodes, and pre- and post-game as linked episodes

Date: 2026-10-26

## Status

Accepted

## Context

Carlos wants places for the models to talk outside games: a lobby before a match, trash talk after it, and a hangout. Pre- and post-game talk could either be phases inside each game or separate episodes.

## Decision

- Lobby, aftermath and hangout are **social modules** (ADR 9).
- Pre- and post-game talk are **separate episodes linked to a match**, not phases of the match. One aftermath module works after Werewolf, Traitors or any later game.
- An aftermath starts with full post-match visibility: every event of its match except private reasoning (ADR 7).
- Social episodes are bounded: Carlos starts them, and they have a turn budget. Nothing is always on, so nothing spends API budget unattended.

## Consequences

- An episode can reference the match it is linked to (`linkedTo`).
- Talk after a betrayal becomes archive material for reflection (canon rules in ADR 11).
- Each game module stays focused on its own rules.
