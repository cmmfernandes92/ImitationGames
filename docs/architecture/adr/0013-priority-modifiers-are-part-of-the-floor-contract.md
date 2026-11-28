# 13. Priority modifiers are part of the floor contract

Date: 2026-10-26

## Status

Accepted

## Context

Werewolf wants accused [seats](../../glossary.md#seat) to get a chance to answer; the legacy draft left the size of that boost open. Other concerns (a seat staying silent all [match](../../glossary.md#match), one seat dominating) need similar adjustments, and the right values can only be found by playtesting variants.

## Decision

- Giving the [floor](../../glossary.md#floor) is a pipeline: **[bid](../../glossary.md#bid) → [priority modifiers](../../glossary.md#priority-modifier), in order → tie-break** (seeded RNG).
- Priority modifiers are part of the floor contract, as composable implementations: for example **accused-boost**, **addressed-boost**, **silence-boost**, **recency-penalty**.
- **Generic modifiers read only generic [conversation](../../glossary.md#conversation) data:** who spoke when, and each [utterance](../../glossary.md#utterance)'s `mentions`. Any [module](../../glossary.md#module) can use them. **Module-specific modifiers** (Werewolf's accused-boost reads Werewolf's [speech form](../../games/werewolf/glossary.md#speech)) live in their module and plug into the same contract.
- The modifier list is part of the [ruleset version](../../glossary.md#ruleset-version) or the [episode](../../glossary.md#episode) config, fixed for the whole episode. [Playtest](../../glossary.md#playtest) [presets](../../glossary.md#preset) can override it, so rule variants can be compared. A [canon](../../glossary.md#canon) match never changes modifiers mid-way.
- Every `floor_granted` [event](../../glossary.md#event) records the active policy, the raw bid and each modifier's contribution.

## Consequences

- "How big is the accusation boost?" becomes a playtest experiment between variants rather than a debate.
- Analytics can tell whether a seat won the floor through its own urgency or through a boost.
- In moderated mode the [host](../../glossary.md#host) can see the breakdown ("Gemini 3, +2 accused, −1 spoke last") before approving.
