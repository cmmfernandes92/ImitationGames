# 30. Outside games are played from the screen, through a harness

Date: 2026-12-07

## Status

Accepted (2026-12-10)

Amends [ADR 6](0006-every-model-call-is-rendered-fresh.md) and [ADR 23](0023-no-reasoning-field-thinking-stays-in-the-logs.md), for [outside games](../../glossary.md#outside-game).

## Context

[Contestants](../../glossary.md#contestant) should also play games that Imitation Games doesn't run: existing games with a window of their own, played live. Such a game has no [module](../../glossary.md#module). Its own program holds its rules and state, and nothing in it emits our [events](../../glossary.md#event).

Three ways in were weighed:
- **Rebuild the game as a module** from its extracted data. That means weeks of work per game, and it may need the publisher's permission.
- **A mod** that reports the game's state and takes the choices. It is tied to one game, and often to one platform.
- **The screen.** The contestant sees a screenshot of the game window and answers with one move, which is turned into keyboard and mouse input. Nothing is extracted or modified.

A prototype of the third way played about 70 turns with Claude Opus on 7 December 2026. It read the screens, played the game and cost about 1.1¢ a turn ([models](../../models.md)). The first game's design is in [games/disco-elysium](../../games/disco-elysium/design.md).

## Decision

- **An outside game is an [episode](../../glossary.md#episode) whose rules and state live in the game's own program.** A new container, the [Screen Harness](../../glossary.md#screen-harness), plays it for one [seat](../../glossary.md#seat). It runs on the machine that runs the game, because it needs that machine's screen, keyboard and pointer.
- **The turn loop** knows no game (principle 1):
  1. it captures the game window;
  2. it renders a [request](../../glossary.md#request);
  3. the seat gives one structured answer (ADR 21) holding a move, plus whatever else the game's design asks for;
  4. the harness checks the answer and turns the move into keyboard and mouse input, but only while the game holds the input focus;
  5. it waits for the game to settle.

  Everything about one game sits in a per-game definition, as a [game module](../../glossary.md#game-module)'s rules do: its key bindings, its window, how it saves, its rules text and its answer [form](../../glossary.md#form).
- **Model requests carry images through the ModelProvider port** (ADR 21). Every adapter whose models read images supports them, so outside games are fair across providers (principle 4). Models that can't read images can't take a seat in one.
- **Prompt layout** (amends ADR 6 for outside games). Stable parts come first and are cached: the framing, the rules, the [mind](../../glossary.md#mind). Then comes the episode's log, appended to. Last come the screenshots, uncached: this turn's, and the last few turns' at reduced size as recent history.
  - A screenshot is sent with its own turn's request and, as history, with the next few. After that it is in the log only as words the seat wrote. Images never enter memory.
  - When the log grows past a set size, the seat's own summary may replace its older part. ADR 6 has the whole history in every prompt; here it doesn't.
- **An [event log](../../glossary.md#event-log), like every episode.**
  - The harness appends the outside game's events to the [Match](../../glossary.md#match) DB through the EventStore port, and its model calls through the [Telemetry](../../glossary.md#telemetry) port.
  - Screenshots are stored as files that events refer to.
  - Which events there are, and their [audiences](../../glossary.md#audience), is the game's design. [Projections](../../glossary.md#projection) give each consumer its view, as everywhere (principle 3).
  - Each outside game has a [game module](../../glossary.md#game-module) package with no engine, since the game runs outside: its events and how they read in a contestant's record. The harness writes those events, and the CLI reads them back for [reflection](../../glossary.md#reflection), as it does every module's.
  - A run that carries on an earlier run's log is its own episode and names the one it continues. It isn't a [linked episode](../../glossary.md#linked-episode): those are a match's [aftermath](../../social/town-hall/glossary.md#aftermath) (ADR 28).
- **A private trail between turns** (amends ADR 23 for outside games). The seat may keep notes from turn to turn, seen by that seat and by developers. Those notes are its only memory of screens it saw once. Everything else in ADR 23 holds: there is no reasoning field, and thinking goes to telemetry only.
- **The mind is loaded** through the NotebookReader port when the episode starts, as in every episode.
- **The stream picture is put together by the streaming software,** not drawn on the game's screen, so screenshots never contain it. Above the game window it shows the [stream overlay](../../glossary.md#stream-overlay).
  - The overlay is a [viewer](../../glossary.md#viewer) of the episode's spectator projection, over a feed the harness serves to that machine only.
  - It reuses the web client's [orb](../../glossary.md#orb) and caption code. It has no [Director](../../glossary.md#director): the game sets the pace.
  - Spoken text comes from a text-to-speech provider, an external system.
- **A host channel.** The [host](../../glossary.md#host), who is the [operator](../../glossary.md#operator), can send the seat a message, and pause, resume, save or stop the episode, from another device. The harness serves this channel on the local network, behind a secret token. A message becomes an event that only that seat sees.

## Consequences

- **The harness is tied to the game's OS.** On macOS it uses screen capture, synthetic input events, on-device text recognition and sound classification. Its terminal app needs the Screen Recording and Accessibility permissions. While it plays, the machine's keyboard and pointer belong to it, which is why the host channel exists.
- **Only models that read images well can play,** and play is only as good as their reading of the screen.
- **The DSL gains the Screen Harness and Stream Overlay containers,** and the outside game and the text-to-speech provider as external systems.
- **The harness was built ahead of parts of this decision.** What it does and doesn't do yet is in the [Disco Elysium design](../../games/disco-elysium/design.md#where-the-harness-stands).
