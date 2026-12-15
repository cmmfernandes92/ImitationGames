# 27. What opens after an episode

Date: 2026-12-05

## Status

Accepted

Amends [ADR 5](0005-visibility-is-per-event-through-an-audience.md), [ADR 10](0010-social-episodes-and-linked-episodes.md) and [ADR 15](0015-the-archive-is-the-event-log.md).

## Context

ADR 5 makes visibility a property of each [event](../../glossary.md#event), through its audience. It says what a [seat](../../glossary.md#seat) may see *during* play. After an [episode](../../glossary.md#episode) ends, other docs say different things:
- ADR 10 opens "every event of its [match](../../glossary.md#match) except private reasoning" to an [aftermath](../../social/town-hall/glossary.md#aftermath).
- ADR 15 says the `MatchRecord` excludes only private reasoning and [telemetry](../../glossary.md#telemetry).
- ADR 23 says a [confessional](../../glossary.md#confessional) is never seen by another seat, "during the match or after it".

Some fields are labelled for "the developers and analysts" only, such as a Werewolf [bid](../../glossary.md#bid) and the reasoning [form](../../glossary.md#form) beside a [speech](../../games/werewolf/glossary.md#speech). Opening those would make their labels false (principle 7).

For memory, the record a [contestant](../../glossary.md#contestant) reflects on needs one clear rule. The game's private moves stop mattering once the game is over: the [wolves](../../games/werewolf/glossary.md#wolves)' chat, a [seer](../../games/werewolf/glossary.md#seer)'s checks, a [tribute](../../games/hunger-games/glossary.md#tribute)'s [orders](../../games/hunger-games/glossary.md#orders). What a seat said only to the audience or to the developers keeps its promise forever.

## Decision

- **An event opens after its episode ends only if it was emitted to open.** `Audience` gains an optional `opensAfterEpisode: true`, set by the [module](../../glossary.md#module) (or the core) on the emissions it chooses. Everything else stays with the seats that could see it during play.
- **Games open their private moves.** In Werewolf that means the wolves' meeting and [kill](../../games/werewolf/glossary.md#kill), the seer's checks, the [doctor](../../games/werewolf/glossary.md#doctor)'s [protections](../../games/werewolf/glossary.md#protection), and the [jester's plan](../../games/werewolf/glossary.md#jesters-plan). In the Hunger Games, orders and [whispers](../../games/hunger-games/glossary.md#whisper). Each module lists its choice in its design doc.
- **Never opened:**
  - confessionals and asides (audience-only lines);
  - developer-only fields, such as bids and speech forms;
  - private state [briefings](../../games/hunger-games/glossary.md#briefing);
  - private reasoning;
  - telemetry.
- **The default is closed.** A forgotten event stays private rather than leaking into a [notebook](../../glossary.md#notebook), where nothing can be taken back.
- **A contestant's record** is everything its seat saw during play (its own confessionals included), plus every event of the episode that opens after it.
- **Labels stay true.** Labels and rules text for the opened moves say "during the match". Labels for the never-opened fields keep "never". The rules text changes, so each module bumps its [ruleset version](../../glossary.md#ruleset-version). Episodes played on the versions before (`werewolf-v1`, `werewolf-v2`, `hunger-games-v1`) can never be [canon](../../glossary.md#canon); every later version can.
- **Amendments:**
  - **ADR 5:** the audience also says whether an event [opens after the episode](../../glossary.md#opens-after-the-episode).
  - **ADR 10:** an aftermath sees every event of its match that opens after it, not every event.
  - **ADR 15:** the `MatchRecord` follows this rule.

## Consequences

- The core stays game-agnostic: it reads a flag and knows no event names.
- Each module needs wording for other seats' formerly private moves, written so it never calls another seat "you". There is a test for that.
- Each module keeps a test listing every event type with whether it opens after the episode, so a new event is a conscious choice.
- Episodes played before the version bump can't be made canon, and a later bump leaves them where they are.
