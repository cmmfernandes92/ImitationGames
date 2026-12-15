# 34. No place is shown until it is whole

Date: 2026-12-15

## Status

Accepted (2026-12-15)

Amends [ADR 24](0024-presentation.md).

## Context

A [viewer](../../glossary.md#viewer) must never see a [place](../../glossary.md#place) in an unfinished state: [seats](../../glossary.md#seat) that are no longer there, the wrong resident, or missing [nameplates](../../glossary.md#nameplate). This holds for every change of place, cuts included, whether watched live or reached through a [catch-up](../../glossary.md#catch-up). Holding the last picture is acceptable, for as long as it takes; a wrong picture is not.

Six constraints are already in force:

- the [Director](../../glossary.md#director) is the only clock ([ADR 24](0024-presentation.md));
- places are built once and switched ([ADR 24](0024-presentation.md));
- every place is prepared before the [episode](../../glossary.md#episode) starts ([ADR 24](0024-presentation.md));
- a catch-up (seek, reconnect, [rewatch](../../glossary.md#rewatch) start) sets a place to a state at once ([ADR 24](0024-presentation.md));
- a [social episode](../../glossary.md#social-episode) may bring its own stage ([ADR 29](0029-social-episodes-may-have-their-own-renderer.md));
- shared client code holds no game's words or numbers ([principle 1](../principles.md), [ADR 24](0024-presentation.md#where-a-games-presentation-lives)).

## Decision

- **Arranged out of sight.** Before a place is shown, the [Stage](../../glossary.md#stage) [arranges](../../glossary.md#arrange) it: it puts the place in its state, lets it settle, compiles what it will draw, and draws it once out of sight. The place on screen, its camera and its finish are untouched meanwhile.
- **The Director waits.** It asks the stage to arrange, and holds until the stage says the place is arranged. No time passes on its clock while it holds; it still uses no timers. There is no time limit. A failure to compile is logged and does not block.
- **Every change of place** is arranged first. A veiled change: arrange, wait, cover, show, uncover. A cut: arrange, wait, then show and its [beat](../../glossary.md#beat) together.
- **What a place is arranged with:** the [module](../../glossary.md#module)'s [`settle`](../../glossary.md#settle) for the [presented](../../glossary.md#received-log--presented-log) state, then the `present` and `title` effects of the first beat played there. Those only say who is there; the beat still plays all its effects.
- **`settle` is required** of every module that plays on the shared stage, enforced by its type. A module with its own stage ([ADR 29](0029-social-episodes-may-have-their-own-renderer.md)) may leave it out; its catch-ups then use the skipped effects.
- **A catch-up** folds everything first and looks only at the place it ends in. The same place as on screen is set at once. Another place is arranged and then shown, and the places passed on the way are never shown.
- **A set is the whole truth.** A place set to a state takes that state even where playing could not, for example a seat that comes back when the viewer seeks back. Played effects keep their own rules.
- **A place shows only who is in it.** A place for one resident shows no [orb](../../glossary.md#orb) until a beat or a set names the resident.

## Consequences

- When a place is ready, pacing is unchanged. A first visit may hold the last picture a [moment](../../glossary.md#moment) longer.
- Each module owes a `settle` that [matches](../../glossary.md#match) playing every [event](../../glossary.md#event): skipping to any event must leave the place as playing up to it would.
- Tests check the order of the Director's steps, the hold, and that `settle` matches playing.
- The stage's hidden draw costs a draw per change of place.
