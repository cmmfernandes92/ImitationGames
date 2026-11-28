# 14. Bids use a shared scale, and every raised hand carries one

Date: 2026-10-26

## Status

Accepted

## Context

With switchable [floor policies](../../glossary.md#floor-policy) (ADR 12), a hangout can move between moderated and [bid](../../glossary.md#bid) mid-conversation. Pending raised hands must either be thrown away or reused, and bids must stay comparable across [modules](../../glossary.md#module) for analysis.

## Decision

- All modules share **one bid scale (0–7)**. Each module writes its own description of every level; the descriptions in the legacy draft are Werewolf v1's.
- **Raising a hand always means `{ bid, reason }`, under every policy.** In moderated mode with "bids off", bids are still collected; the [host](../../glossary.md#host) just doesn't see them.
- On a policy switch:
  - **to bid:** pending hands become the bids for the first automatic decision; [seats](../../glossary.md#seat) without a raised hand count as bid 0. After that [utterance](../../glossary.md#utterance), every seat bids fresh as usual, so a stale bid affects one decision at most.
  - **to moderated:** the bid [round](../../glossary.md#round) in progress finishes; the seats that lost it appear as raised hands with their bids.
  - **to round-robin or open:** pending hands are closed, each with an [event](../../glossary.md#event).
- `floor_policy_changed` lists which hands were carried over.
- Every bid records the policy it was made under.

## Consequences

- Switching saves a round of model calls and leaves nothing in limbo for a replay.
- Analytics can compare bidding behaviour when a human chooses versus an algorithm.
