# 22. Human and guided seats in the terminal

Date: 2026-11-16

## Status

Accepted; partly superseded by ADR 33 (canon, the human's name, the guided-seat marker)

## Context

The design has a `HumanAgent` (glossary) answering over the Game Server's [seat](../../glossary.md#seat) channel (ADR 19), but no human could play yet. There was also no way to steer an AI [player](../../glossary.md#player) through a [match](../../glossary.md#match) without breaking the other players' information (principles 3, 4 and 7). The alternative, an [agent](../../glossary.md#agent) that reads or rewrites other players' prompts, was considered and rejected.

## Decision

- **A human can play one seat from the CLI terminal** (`--human <seat id>`), as the human [contestant](../../glossary.md#contestant).
- **A [guided seat](../../glossary.md#guided-seat)** (glossary): an AI seat whose human director gives it a direction at the start of each night and each day (`--guide <seat id>`). The direction goes into that seat's [requests](../../glossary.md#request); the model still plays its own seat, sees only its own view and writes its own answers.
- **Every player is told that a human plays or guides a seat, but not which one.** For example: "one player is a human", or "one of them is guided by a human director". In a named cast, where every seat is named after its model, the human's seat keeps its model's name and the players are told that one of the names is played by a human. The prompts promise exact labels, so the cast can't be described as all-AI when it isn't.
- **The terminal shows only that seat's view,** in the same words the AI players read. The full log is written to `data/logs` when the match ends.
- **One of `--human` or `--guide` per match:** one [person](../../glossary.md#person) seeing two seats' views would be unfair.
- **The direction is asked for the first time the guided seat acts in a night or day,** not when the [phase](../../glossary.md#phase) starts. So the match waits for it, and a seat that doesn't act at night (a [villager](../../games/werewolf/glossary.md#villager)) isn't asked. It applies until the next night or day, and Enter means no direction.
- **The human seat keeps its seat name** (for example "Haiku 3"), so the name doesn't reveal who is human.
- **The terminal fills in the [speech form](../../games/werewolf/glossary.md#speech)'s mentions from the names in what the human types.** Intent, accusation and claimed [role](../../games/werewolf/glossary.md#role) are quick picks; reasoning is left empty.
- **Roles can be fixed per seat,** not only per contestant (`seatPins`, CLI `--role haiku-3=jester`), because in an all-Haiku cast every seat is the same contestant. This lets a match fix who plays the [jester](../../games/werewolf/glossary.md#jester). When any role is fixed, players are told "some players' roles were fixed before the deal", without who or which, so "dealt at random" stays true (principle 7). A pinned jester turns the jester mix on.
- **The terminal player is a CLI adapter** (`apps/cli/src/human.ts`). The Game Server's seat channel remains the design for play from the web client.

## Consequences

- [Playtests](../../glossary.md#playtest) can include a human or a steered player without any change to the engine or the other agents.
- Matches with a human or guided seat are experiments; they shouldn't count as [canon](../../glossary.md#canon).
- A seat doesn't yet record that it was guided. The direction is in that seat's stored prompts, but analytics should get an explicit marker when the Seat gains one.
