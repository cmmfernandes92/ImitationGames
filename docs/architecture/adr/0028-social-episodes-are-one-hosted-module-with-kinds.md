# 28. Social episodes are one hosted module with kinds

Date: 2026-12-05

## Status

Accepted

Amends [ADR 10](0010-social-episodes-and-linked-episodes.md), [ADR 12](0012-turn-taking-is-a-floor-policy-per-conversation.md) and [ADR 15](0015-the-archive-is-the-event-log.md).

## Context

- **ADR 10** names three [social modules](../../glossary.md#social-module): a lobby, an [aftermath](../../social/town-hall/glossary.md#aftermath) and a hangout.
- **ADR 12** gives [social episodes](../../glossary.md#social-episode) a [host](../../glossary.md#host) who answers [floor](../../glossary.md#floor) [requests](../../glossary.md#request), and an automatic host for headless runs. A [phase](../../glossary.md#phase) has no way to ask the host anything.
- **ADR 11** already says that a [linked episode](../../glossary.md#linked-episode) has no [canon](../../glossary.md#canon) flag of its own: it follows its [match](../../glossary.md#match).

A prototype ran outside the repo: a [gathering](../../social/town-hall/glossary.md#gathering) of every consented [contestant](../../glossary.md#contestant), with the [operator](../../glossary.md#operator) speaking and giving the floor. It showed the following:
- The [kinds](../../social/town-hall/glossary.md#kind) of social episode differ only in configuration: who is there, whether a match comes with it, and how the floor is given. Their rules are the same.
- After a match, the operator wants each contestant to speak once, in order, with no one moderating.
- Each contestant brings only its [mind](../../glossary.md#mind) to an [episode](../../glossary.md#episode). So an aftermath must be given the match it follows, or nobody remembers it.

Starting a social episode with real models needs the cast, consent, canon checks, minds and match records. All of that lives in the CLI, and the Game Server may not import the CLI (ADR 2, enforced by the dependency rules).

## Decision

1. **One social module, the [town hall](../../glossary.md#town-hall).** Its kinds are configuration, not rules:
   - a **gathering** has no linked match;
   - an **aftermath** is linked to the match it follows.

   A lobby can come back as a kind if one is ever wanted.

   *Amends ADR 10:* lobby, aftermath and hangout are no longer separate [modules](../../glossary.md#module), and "hangout" becomes "gathering".
2. **A `Host` port, beside `Agent`.**
   - A phase may ask the host what comes next, and may take a command the host sent unprompted (close, or switch the [floor policy](../../glossary.md#floor-policy)).
   - The host is asked only when no [seat](../../glossary.md#seat) is being asked. A command takes effect at the next floor decision (ADR 12).
   - The host may speak. Its lines are the module's [events](../../glossary.md#event).
   - There is no automatic host. An episode without a [person](../../glossary.md#person) runs a floor policy that needs none: everyone speaking once, in a set order.
   - The town hall's moderated policy has no raised hands: the host picks freely.

   *Amends ADR 12:* the automatic host, and raised hands in moderated.
3. **Linked episodes.**
   - The episode record names its match (`linkedTo`).
   - When an aftermath starts, each seat's record of the match (ADR 27) is copied into the aftermath's own log, as an event only that seat sees. The aftermath is complete on its own.
   - The [archive](../../glossary.md#archive) reads a match together with its aftermath, and one [reflection](../../glossary.md#reflection) covers both. An aftermath that was cut short is still read, marked as cut short.
   - Canon follows ADR 11 as written.

   *Amends ADR 15:* the archive groups a match with its linked episodes.
4. **The CLI prepares, the Game Server hosts.**
   - To start a social episode, the Game Server runs a CLI command. The command does the casting, the consent and canon checks, the minds and the [linked records](../../social/town-hall/glossary.md#linked-record), and prints one setup.
   - Or it prints a list of problems. Each problem names the check that failed, whom it concerns, and why.
   - The setup's type is part of the core's ports.
   - The Game Server never opens the Memory DB.

## Consequences

- The core gains a port, two calls in the phase context and one shared floor event (`floor_policy_changed`). It still knows no game and no kind of social episode.
- The runner can't resume an episode. A later gathering is a new episode, and the contestants carry the earlier ones in their minds.
- Starting a social episode on the Game Server runs one CLI process. If a check fails, its problem reaches the operator word for word.
- The town hall's design (the kinds, the floor modes, the [word limit](../../social/town-hall/glossary.md#word-limit), the prompts) lives in [its design doc](../../social/town-hall/design.md), not here.
