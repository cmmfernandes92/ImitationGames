# Town hall domain model

The structure of a [town hall](../../glossary.md#town-hall) [episode](../../glossary.md#episode). The shared parts ([Episode](../../architecture/domain-model.md), [Seat](../../glossary.md#seat), EventLog, [Conversation](../../glossary.md#conversation)) are in the [system domain model](../../architecture/domain-model.md). How it runs is in the [design](design.md).

```mermaid
classDiagram
  direction LR
  class TownHall {
    <<state, folded from events>>
    kind
    floor
    order
    spoken
    utterances
    closed
  }
  class Config {
    <<value>>
    kind: gathering | aftermath
    hostName
    place
    opening?
    floor: moderated | in-turn
    then?: moderated
    order
    words: asked, cut
    budget
    bodies
    linkedRecords?
  }
  class Host {
    <<participant, not a seat>>
  }
  class Utterance {
    <<event>>
    seat
    text
    mentions
    silent?
    failed?
    cut?
  }
  class LinkedRecord {
    <<event, one seat>>
    seat
    matchId
    text
  }
  TownHall --> "1" Config : from the episode config
  TownHall "1" *-- "*" Utterance
  TownHall "1" *-- "*" LinkedRecord : aftermath only
  Host ..> TownHall : says, gives the floor, closes, switches
```

**Invariants**

- An [aftermath](glossary.md#aftermath) has exactly one [linked record](glossary.md#linked-record) per seat. A [gathering](glossary.md#gathering) has none.
- The in-turn order holds every seat exactly once.
- The [word limit](glossary.md#word-limit)'s cut is never below what the [request](../../glossary.md#request) asks for.
- The [host](../../glossary.md#host) is asked only in moderated mode, and only while no seat is being asked.
- A [host command](../../glossary.md#host-command) takes effect at the next [floor](../../glossary.md#floor) decision, never during an [utterance](../../glossary.md#utterance).
- After `town_hall_closed`, nothing more is asked; the [ending](../../glossary.md#ending) is closed.
- An utterance over the cut is shortened at the last full sentence and marked with the words it had.
