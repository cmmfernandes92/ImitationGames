# 21. Werewolf v1 ruleset

Date: 2026-10-26

## Status

Accepted

## Context

Werewolf v1 was designed in the legacy draft and is not bound to Werewolf Arena's rules. Game rules belong in a versioned ruleset spec, which doesn't exist yet.

## Decision

- The legacy draft's "Werewolf v1 ruleset" section is accepted as Werewolf v1. Its main points:
  - 8 seats: 2 wolves, 1 seer, 5 villagers. Roles dealt by the seeded RNG; config can pin roles to contestants.
  - Village wins when no wolves are alive; wolves win when living wolves are at least living non-wolves. The ending check runs after every death.
  - No roles revealed on death; all roles revealed at the end.
  - Night (wolf meeting, then seer, then future roles one at a time) → dawn → day discussion → vote → last words.
  - Secret ballot for every living player, then a public reveal where each voter announces their vote and why. Plurality exile; a tie means no exile. Secret ballot is also a Traitors rule.
  - Last words for the exiled player only; night victims die in silence.
  - No round cap; the ending check ends every match.
- Day discussion uses the **bid** floor policy, not switchable (ADR 12). Its cap is bidding rounds with one speaker per round (3 in the skeleton), to be revisited with real models.
- The 0–7 bid level descriptions in the legacy draft are Werewolf v1's (ADR 14).
- The rules move into `docs/games/werewolf/ruleset-v1.md` with numbered rule IDs. Until then, the legacy section is the reference.

## Consequences

- Open, carried from the legacy draft and the research doc: whether to add a doctor (leaning: wait for playtests); whether to allow a no-exile vote option, which the research recommends; which priority modifiers Werewolf v1 uses (to be tested as variants, ADR 13).
- Every rule switch listed in the research doc's rule-switch table should be pinned explicitly in the ruleset spec.
