# 12. Turn-taking is a floor policy per conversation

Date: 2026-10-26

## Status

Accepted

Amended by [ADR 28](0028-social-episodes-are-one-hosted-module-with-kinds.md)

## Context

The legacy draft presented urgency bidding as how the whole system decides who speaks. Different [modules](../../glossary.md#module) need different turn-taking: Werewolf's [day discussion](../../games/werewolf/glossary.md#day-discussion) suits bidding, a [wolf meeting](../../games/werewolf/glossary.md#wolf-meeting) suits alternating turns, a future Monopoly is mostly fixed game turns with occasional negotiation, and in a hangout the [host](../../glossary.md#host) may choose speakers.

## Decision

- **Game turns** (the flow of [phases](../../glossary.md#phase)) stay each module's own business. This ADR is about the **[conversation](../../glossary.md#conversation) [floor](../../glossary.md#floor)**: who speaks next inside a conversation.
- A **conversation** is a bounded exchange inside a phase: participants, audience, [cap](../../glossary.md#cap) and [floor policy](../../glossary.md#floor-policy).
- **Floor policies** are interchangeable implementations of one contract (Strategy pattern), written once in a shared, pure mechanics package that modules import: **[bid](../../glossary.md#bid)**, **round-robin**, **moderated** ([seats](../../glossary.md#seat) [raise hands](../../glossary.md#raise-hand), the host chooses), **open** (everyone answers at once). A module may write its own policy if none fits.
- Each module declares a **[floor rule](../../glossary.md#floor-rule)** per conversation kind: allowed policies, default, and whether the policy is switchable during the [episode](../../glossary.md#episode).
- Three layers decide the policy:
  - the **module rule** decides what is permitted;
  - the **episode config** picks the starting policy, and may narrow the rule but never widen it;
  - **[host commands](../../glossary.md#host-command)** switch the policy at runtime, if the rule allows.
- A switch is an [event](../../glossary.md#event) (`floor_policy_changed`) and takes effect at the next floor decision, never mid-utterance. In a hangout, switching mid-conversation is allowed.
- The **host** is a participant who answers floor [requests](../../glossary.md#request) without being a seat: the [operator](../../glossary.md#operator) in [social episodes](../../glossary.md#social-episode), an automatic host in headless runs. The WebSocket carries a host channel alongside the seat channel.
- **Moderated floor is for social episodes only.** Host moderation in competitive [matches](../../glossary.md#match) is out of scope.
- All policies emit shared events: `hand_raised`, `bid_placed`, `floor_granted`, `floor_denied`, `floor_policy_changed`.

## Consequences

- The legacy draft's "Bid scale" and "Discussion cap" decisions become Werewolf's own design decisions ([Werewolf design](../../games/werewolf/design.md)), not system ones.
- Floor analytics (who dominates, bid distributions) work the same in every module.
- Headless runs of moderated episodes need an automatic host.
