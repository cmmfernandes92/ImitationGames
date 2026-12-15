# Werewolf: domain model

Werewolf as its own bounded context: its state, its [events](../../glossary.md#event) and who sees each, its [requests](../../glossary.md#request), and the invariants the code keeps. How a [match](../../glossary.md#match) runs and why is in the [Werewolf design](design.md); the terms are in the [Werewolf glossary](glossary.md). The code is [`packages/modules/werewolf/src/domain/`](../../../packages/modules/werewolf/src/domain/).

## Where it sits

Werewolf is a [game module](../../glossary.md#game-module). It conforms to the Play context's [module](../../glossary.md#module) contract, and publishes a types-only contract for its presentation ([domain model](../../architecture/domain-model.md), [ADR 9](../../architecture/adr/0009-the-engine-runs-episodes-and-knows-no-winners.md), [ADR 24](../../architecture/adr/0024-presentation.md)).

```mermaid
flowchart LR
  Play["Play: episode runner, event log, audiences"] -->|"runs phases; folds events with apply; asks checkEnd after every event"| Werewolf["Werewolf module"]
  Werewolf -->|"conformist: the module contract"| Play
  Werewolf -->|"uses: bid floor, round-robin, plurality tally"| Mechanics["Mechanics"]
  Werewolf -->|"published language: its event catalog, through its contract"| Presentation["Presentation: the Werewolf presenter"]
  Werewolf -->|"its words for AI seats"| Kit["Prompt kit"]
```

The core never sees a [role](glossary.md#role), a [team](../../glossary.md#team) or a winner: those are Werewolf's ([principle 1](../../architecture/principles.md)). The [outcome](../../glossary.md#outcome) the core stores is opaque to it.

## Roles, teams and abilities

A role is dealt to each [seat](../../glossary.md#seat) at setup and never changes. The role decides the team, and the team decides who wins; the [abilities](../../glossary.md#ability) decide what the seat can do at night ([`roles.ts`](../../../packages/modules/werewolf/src/domain/roles.ts)). What each role does is in the design's [roles table](design.md#roles-and-teams).

```mermaid
classDiagram
  direction LR
  class Role {
    <<value>>
    wolf, seer, doctor, jester, villager
  }
  class Team {
    <<value>>
    village, wolves, jester
  }
  class Ability {
    <<value>>
    kill, inspect, protect
  }
  Role --> "1" Team : team
  Role --> "0..*" Ability : abilities
```

## State

The match state is a fold over the [event log](../../glossary.md#event-log): only `apply` builds it ([ADR 3](../../architecture/adr/0003-episode-state-is-a-fold-over-an-append-only-event-log.md); [`state.ts`](../../../packages/modules/werewolf/src/domain/state.ts)). The roles are part of it, so only code that may know them reads it: the [phases](../../glossary.md#phase), the [ending](../../glossary.md#ending) check and the [confessional](../../glossary.md#confessional) rules, never a seat's prompt.

```mermaid
classDiagram
  direction LR
  class WerewolfState {
    seatOrder
    roles: seat to role
    alive: seat to boolean
    position: round and phase
  }
  class Night {
    pendingKill
    protection: doctor and target
    lastProtected: round and target
    checked: seats the seer has checked
    checkRounds
  }
  class Day {
    discussion: speaker and mentions
    claims: seat to role and round
    confessionals: seat and round
    exiledThisRound
  }
  class Ending {
    jesterExiled
  }
  WerewolfState *-- Night
  WerewolfState *-- Day
  WerewolfState *-- Ending
```

The three groups are only a way to read the fields; in code they are one flat record.

| Field | Set by | Cleared by |
| --- | --- | --- |
| `roles` | `role_assigned` | never |
| `alive` | starts all true; `death` sets false | never |
| `position` | `phase_started` | never |
| `pendingKill` | `wolf_choice` | `kill_prevented`, or a night `death` |
| `protection` | `doctor_protect` | the next night's `phase_started` |
| `lastProtected` | `doctor_protect` | never (it is the no-repeat rule's memory) |
| `checked`, `checkRounds` | `seer_check` | never |
| `discussion` | each `speech_form` | the next [day discussion](glossary.md#day-discussion)'s `phase_started` |
| `claims` | a `speech_form` with a claimed role | never |
| `confessionals` | `confessional` | never |
| `exiledThisRound` | `vote_result` | the next night's `phase_started` |
| `jesterExiled` | an [exile](glossary.md#exile) `death` of the [jester](glossary.md#jester) | never |

## Events and who sees them

Each fact with a different audience is its own event ([ADR 5](../../architecture/adr/0005-visibility-is-per-event-through-an-audience.md); [`events.ts`](../../../packages/modules/werewolf/src/domain/events.ts)). The audience is set where the event is emitted, in the phases, and says too whether the event [opens after the episode](../../glossary.md#opens-after-the-episode): once the match is over, every [contestant](../../glossary.md#contestant) may see it ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)). Events are closed by default. The "After the match" column below lists the choice; why is in the [design](design.md#what-opens-after-the-match), and a test keeps the list and the code in step.

How the pieces relate. A phase emits each event with an audience, and it picks that audience from the seats' roles: an event for the wolves names the living wolves, one for the seer names the seer. Every view is then a filter over the same event log: a seat's view is the events whose audience names it, and the spectator view is the events the spectator may see. A player only ever reads its own seat's view, rendered into its prompts; the screen shows the spectator view, or the human seat's own view when a human plays.

```mermaid
flowchart LR
  seat["Seat"] -->|"is dealt"| role["Role"]
  phase["Phase"] -->|"emits"| event["Event"]
  role -->|"decides which seats<br/>a phase names"| audience
  event -->|"carries"| audience["Audience:<br/>which seats, and the spectator or not"]
  audience -->|"filters the event log into"| seatview["Seat view, one per seat"]
  audience -->|"filters the event log into"| specview["Spectator view"]
  seatview -->|"rendered into"| prompt["That player's prompts"]
  specview -->|"played by the Director"| screen["The screen"]
```

Who sees what. The views sit in the middle. On the left, events that only some roles see, each pointing at the views it appears in. On the right, events that reach every view, or only each seat's own, pointing at the whole group.

```mermaid
flowchart LR
  e2["wolf_pack, wolf_message, wolf_pick, wolf_choice,<br/>floor_granted in the wolf meeting"]
  e3["seer_check, seer_result"]
  e4["doctor_protect"]
  e7["kill_prevented, aside,<br/>floor_granted in the day"]
  subgraph views["Views"]
    subgraph seatviews["Seat views"]
      wv["A wolf's view"]
      sv["The seer's view"]
      dv["The doctor's view"]
      vv["A villager's or the jester's view"]
    end
    sp["Spectator view"]
  end
  e1["death, no_night_death, utterance,<br/>vote_revealed, vote_result,<br/>last_words, roles_revealed"]
  e5["role_assigned, confessional, jester_plan"]
  e6["bid_placed, speech_form"]
  e2 -->|"wolves + spectator"| wv
  e2 --> sp
  e3 -->|"seer + spectator"| sv
  e3 --> sp
  e4 -->|"doctor + spectator"| dv
  e4 --> sp
  e7 -->|"spectator only"| sp
  views ~~~ e1
  views ~~~ e5
  seatviews ~~~ e6
  e1 -->|"everyone"| views
  e5 -->|"its own seat's view, and the spectator's"| views
  e6 -->|"its own seat's view only"| seatviews
```

| Event | When | Seen by | After the match |
| --- | --- | --- | --- |
| `role_assigned` | Setup, one per seat | That seat and the spectator | Opens |
| `wolf_pack` | Setup | The [wolves](glossary.md#wolves) and the spectator | Opens |
| `jester_plan` | Night 1, if there is a jester | The jester and the spectator | Opens |
| `wolf_message` | The [wolf meeting](glossary.md#wolf-meeting) | The wolves and the spectator | Opens |
| `wolf_pick` | Each [wolf](glossary.md#wolf)'s [kill](glossary.md#kill) pick | The wolves and the spectator | Opens |
| `wolf_choice` | The chosen target | The wolves and the spectator | Opens |
| `seer_check`, `seer_result` | The [seer](glossary.md#seer)'s check and its answer | The seer and the spectator | Opens |
| `doctor_protect` | The [doctor](glossary.md#doctor)'s [protection](glossary.md#protection) | The doctor and the spectator | Opens |
| `kill_prevented` | [Dawn](glossary.md#dawn), when the target was protected | The spectator only | Opens |
| `aside` (core) | A [night action](glossary.md#night-action)'s aside: what the seat tells the audience about it | The spectator only | Never |
| `no_night_death` | Dawn, when nobody died | Everyone | (public) |
| `death` | A night kill or an exile; carries the team, never the role | Everyone | (public) |
| `bid_placed` (core) | Each [bid](../../glossary.md#bid) in the day discussion | That bidder only | Never |
| `floor_granted` (core) | Each [bidding round](glossary.md#bidding-round); each wolf-meeting turn | The spectator; in the wolf meeting, the wolves and the spectator | Opens in the wolf meeting; never in the day |
| `confessional` | Right before a granted speaker's [speech](glossary.md#speech) | That seat and the spectator | Never |
| `speech_form` | Each speech's structured part: intent, accusing, mentions, claimed role | That speaker only | Never |
| `utterance` | Each speech's text | Everyone | (public) |
| `vote_revealed` | Each [vote](glossary.md#vote) and its sentence | Everyone | (public) |
| `vote_result` | The counts, the exile or none, the tie | Everyone | (public) |
| `last_words` | After an exile | Everyone | (public) |
| `roles_revealed` | After the ending | Everyone | (public) |

The core's `reasoning` (scripted and human seats only, ADR 23) goes to its seat alone and never opens.

## Requests

What a phase asks a seat ([`requests.ts`](../../../packages/modules/werewolf/src/domain/requests.ts)). Every answer is validated against its schema, repaired once, then replaced by the request's fallback ([ADR 8](../../architecture/adr/0008-actions-are-validated-forms.md)); what each fallback is, and why, is in the design's [fallbacks](design.md#when-a-seat-cant-answer).

| Request | Asked of | Answer |
| --- | --- | --- |
| `jester-plan` | The jester, night 1 | Text |
| `wolf-message` | Each wolf, in turn | Text |
| `kill` | Every living wolf, at once | A living non-wolf, and an aside |
| `inspect` | The seer | A living [player](../../glossary.md#player) it hasn't checked, and an aside |
| `protect` | The doctor | A living player other than last night's, and an aside |
| `bid` | Every living seat except the last speaker, at once | A bid (0–7), a reason, and whether it would like a confessional |
| `confessional` | A speaker whose confessional was granted | Text |
| `speech` | The speaker | Intent, accusing, mentions, claimed role, text |
| `vote` | Every living seat, at once | Another living player or nobody, and a sentence |
| `last-words` | The exiled player | Text |

## Invariants

- **Roles are dealt once**, by the seeded RNG after pins, and match the role mix exactly; `nobody` can't be a seat id.
- **The dead never act,** except the exiled player's [last words](glossary.md#last-words).
- **A night kill takes effect only at dawn,** and only if its target wasn't protected that night.
- **The doctor never protects the same player two nights running.**
- **The seer never checks the same player twice,** nor itself.
- **A death reveals the team, never the role;** every role is revealed only after the ending.
- **The ending is checked after every event,** jester first, then no wolves, then [parity](glossary.md#parity), so play stops at the death that ends the match; only the [role reveal](glossary.md#role-reveal) follows.
- **At most one confessional per team per [round](../../glossary.md#round),** and only for a seat that asked and that a [granting rule](design.md#confessionals) holds for.
- **Nobody speaks in two bidding rounds in a row.**
