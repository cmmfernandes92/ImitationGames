# 12. Turn-taking is a floor policy per conversation

Date: 2026-10-26

## Status

Accepted

## Context

The legacy draft presented urgency bidding as how the whole system decides who speaks. Different modules need different turn-taking: Werewolf's day discussion suits bidding, a wolf meeting suits alternating turns, a future Monopoly is mostly fixed game turns with occasional negotiation, and in a hangout Carlos may want to choose speakers himself.

## Decision

- **Game turns** (the flow of phases) stay each module's own business. This ADR is about the **conversation floor**: who speaks next inside a conversation.
- A **conversation** is a bounded exchange inside a phase: participants, audience, cap and floor policy.
- **Floor policies** are interchangeable implementations of one contract (Strategy pattern), written once in a shared, pure mechanics package that modules import: **bid**, **round-robin**, **moderated** (seats raise hands, the host chooses), **open** (everyone answers at once). A module may write its own policy if none fits.
- Each module declares a **floor rule** per conversation kind: allowed policies, default, and whether the policy is switchable during the episode.
- Three layers decide the policy:
  - the **module rule** decides what is permitted;
  - the **episode config** picks the starting policy, and may narrow the rule but never widen it;
  - **host commands** switch the policy at runtime, if the rule allows.
- A switch is an event (`floor_policy_changed`) and takes effect at the next floor decision, never mid-utterance. In a hangout, switching mid-conversation is allowed.
- The **host** is a participant who answers floor requests without being a seat: Carlos in social episodes, an automatic host in headless runs. The WebSocket carries a host channel alongside the seat channel.
- **Moderated floor is for social episodes only.** Host moderation in competitive matches is out of scope.
- All policies emit shared events: `hand_raised`, `bid_placed`, `floor_granted`, `floor_denied`, `floor_policy_changed`.

## Consequences

- The legacy draft's "Bid scale" and "Discussion cap" decisions become Werewolf v1 ruleset decisions (ADR 21), not system ones.
- Floor analytics (who dominates, bid distributions) work the same in every module.
- Headless runs of moderated episodes need an automatic host.
