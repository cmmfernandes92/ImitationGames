# 9. The engine runs episodes and knows no winners

Date: 2026-10-26

## Status

Accepted

## Context

The legacy draft called what the engine runs a *[Match](../../glossary.md#match)*, ended it only through `checkWin`, and treated hitting the [round](../../glossary.md#round) [safety limit](../../glossary.md#safety-limit) as a bug. Social spaces (a lobby, a post-game [aftermath](../../social/town-hall/glossary.md#aftermath), a hangout) need everything the engine provides ([requests](../../glossary.md#request), [bids](../../glossary.md#bid), audiences, [projections](../../glossary.md#projection), [telemetry](../../glossary.md#telemetry), [archive](../../glossary.md#archive)) but have no winners. They would break that rule.

## Decision

- The engine runs **[episodes](../../glossary.md#episode)**. Each episode is a run of a **[module](../../glossary.md#module)**, which plugs in through one contract, `ModuleDefinition` (the legacy draft's `GameDefinition`, generalised).
- Each module defines `checkEnd(state)`, returning nothing (keep going) or an **[ending](../../glossary.md#ending)**: an [outcome](../../glossary.md#outcome) with winners, closed, or aborted.
- **[Game modules](../../glossary.md#game-module)** end with an outcome. Werewolf's `checkEnd` is the legacy draft's `checkWin`, run after every death.
- **[Social modules](../../glossary.md#social-module)** end as closed: their turn [budget](../../social/town-hall/glossary.md#budget) runs out, or the [host](../../glossary.md#host) closes them.
- A **match** is an episode of a game module. The word stays, with that narrower meaning.
- The runner's safety limit (default 20 rounds) aborts any episode that reaches it. For a game module that means a bug. Social modules end through their budget, which is a rule stated in prompts, so a correct [social episode](../../glossary.md#social-episode) never reaches the limit either.

## Consequences

- Principle 1 extends: the core knows no game *and no winner*.
- Terms in code use Episode where the legacy draft said Match, except for things that only exist for games (outcome, [teams](../../glossary.md#team)).
- Social modules reuse every engine capability without special cases.
