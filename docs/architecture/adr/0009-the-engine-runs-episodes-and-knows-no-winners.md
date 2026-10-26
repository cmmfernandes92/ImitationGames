# 9. The engine runs episodes and knows no winners

Date: 2026-10-26

## Status

Accepted

## Context

The legacy draft called what the engine runs a *Match*, ended it only through `checkWin`, and treated hitting the round safety limit as a bug. Social spaces (a lobby, a post-game aftermath, a hangout) need everything the engine provides (requests, bids, audiences, projections, telemetry, archive) but have no winners. They would break that rule.

## Decision

- The engine runs **episodes**. Each episode is a run of a **module**, which plugs in through one contract, `ModuleDefinition` (the legacy draft's `GameDefinition`, generalised).
- Each module defines `checkEnd(state)`, returning nothing (keep going) or an **ending**: an outcome with winners, closed, or aborted.
- **Game modules** end with an outcome. Werewolf's `checkEnd` is the legacy draft's `checkWin`, run after every death.
- **Social modules** end as closed: their turn budget runs out, or the host closes them.
- A **match** is an episode of a game module. The word stays, with that narrower meaning.
- The runner's safety limit (default 20 rounds) aborts any episode that reaches it. For a game module that means a bug. Social modules end through their budget, which is a rule stated in prompts, so a correct social episode never reaches the limit either.

## Consequences

- Principle 1 extends: the core knows no game *and no winner*.
- Terms in code use Episode where the legacy draft said Match, except for things that only exist for games (outcome, teams).
- Social modules reuse every engine capability without special cases.
