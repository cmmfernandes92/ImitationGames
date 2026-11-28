# Domain model

Terms are defined in the [glossary](../glossary.md); this file covers the system's bounded contexts, their aggregates and their invariants. Field lists show the idea, not final types, and describe the target: what isn't built yet is marked *planned*. A [game module](../glossary.md#game-module) is a bounded context of its own, with its own domain model: [Werewolf](../games/werewolf/domain-model.md).

## Bounded contexts

| Context | Kind | Owns |
| --- | --- | --- |
| **Play** | Core | [Episodes](../glossary.md#episode), [seats](../glossary.md#seat), [event logs](../glossary.md#event-log), [modules](../glossary.md#module), [conversations](../glossary.md#conversation) and the [floor](../glossary.md#floor) |
| **Memory** | Core | [Notebooks](../glossary.md#notebook), [reflection](../glossary.md#reflection) and [compaction](../glossary.md#compaction) sessions, the [archive](../glossary.md#archive) view (planned) |
| **Casting** | Supporting | [Contestants](../glossary.md#contestant), [model bindings](../glossary.md#model-binding), [casting consent](../glossary.md#casting-consent) |
| **Playtesting** | Supporting | [Presets](../glossary.md#preset), [playtest batches](../glossary.md#playtest-batch), [designer notes](../glossary.md#designer-note) (planned) |
| **Model Gateway** | Generic | Calls to model providers and their [telemetry](../glossary.md#telemetry) |
| **Presentation** | Read model | What the screen shows: [projections](../glossary.md#projection), each module's [presenter](../glossary.md#presenter), and pacing |
| **Analytics** | Read model | Flattened facts and dimensions for analysis |

Play and Memory are the core because together they are the product: games, plus rivalries that last.

## Context map

```mermaid
flowchart LR
  Casting -->|"customer/supplier: seats reference contestants and snapshot bindings"| Play
  Memory -->|"pinned memory snapshot, through a port"| Play
  Play -->|"published language: event envelope + module event catalogs"| Memory
  Play -->|"published language"| Analytics
  Play -->|"published language"| Presentation
  Gateway["Model Gateway"] -.->|"ModelProvider port"| Play
  Gateway -.->|"ModelProvider port"| Memory
  Modules["Game and social modules"] -->|"conformist: ModuleDefinition contract"| Play
  Playtesting -->|"starts episodes from presets"| Play
```

- **Play publishes, everyone else conforms.** Memory, Analytics and Presentation consume the [event](../glossary.md#event) envelope and each module's event catalog. They never reach into Play's state.
- **Memory to Play is one-way at runtime.** Play reads a pinned-memory snapshot at episode start through a port. It never writes memory (ADR 16).
- **Contexts reference each other by ID only** (`ContestantId`, `EpisodeId`, `NotebookRevision`), never by holding each other's objects.

## Aggregates

The aggregate roots and how they reference each other. Seat is shown because the references from Play start there. A filled diamond means "inside the aggregate"; a dashed arrow is a reference by ID. Fields and invariants stay in the tables below.

```mermaid
classDiagram
  direction LR
  namespace Casting {
    class Contestant
  }
  namespace Play {
    class Episode
    class Seat
  }
  namespace Memory {
    class Notebook
    class ReflectionSession
    class CompactionSession
  }
  namespace Playtesting {
    class PlaytestBatch
  }
  <<aggregate>> Contestant
  <<aggregate>> Episode
  <<entity>> Seat
  <<aggregate>> Notebook
  <<aggregate>> ReflectionSession
  <<aggregate>> CompactionSession
  <<aggregate>> PlaytestBatch
  Episode "1" *-- "*" Seat
  Episode ..> Episode : linkedTo
  Seat ..> Contestant : contestantId
  Seat ..> Notebook : notebookRevision
  Notebook ..> Contestant : contestantId
  ReflectionSession ..> Contestant : contestantId
  ReflectionSession ..> Episode : episodes
  ReflectionSession ..> Notebook : startRevision, endRevision
  CompactionSession ..> Contestant : contestantId
  PlaytestBatch ..> Episode : episodes
```

## Play

### Episode (aggregate root)

```mermaid
classDiagram
  direction LR
  class Episode {
    <<aggregate>>
  }
  class Seat {
    <<entity>>
  }
  class Conversation {
    <<entity>>
  }
  class EventEnvelope {
    <<value>>
  }
  class Audience {
    <<value>>
  }
  class Ending {
    <<value>>
  }
  class EventLog
  class Utterance
  Episode "1" *-- "*" Seat
  Episode "1" *-- "1" EventLog
  EventLog "1" *-- "*" EventEnvelope
  EventEnvelope --> "1" Audience
  Episode "1" *-- "0..1" Ending
  Episode "1" *-- "*" Conversation : folded from events
  Conversation --> "1" Audience
  Conversation "1" *-- "*" Utterance
```

| Field | Notes |
| --- | --- |
| `id` | `EpisodeId` |
| `moduleId`, `rulesetVersion` | Fixed at creation |
| `config` | Including [floor policy](../glossary.md#floor-policy) choices and [priority modifiers](../glossary.md#priority-modifier), within what the module permits |
| `seed` | For the seeded RNG; stored |
| `canon` | Settable after the episode ends; locked once reflection reads it (ADR 11). Planned |
| `linkedTo?` | For a linked [social episode](../glossary.md#social-episode): the [match](../glossary.md#match) it belongs to. Planned |
| `status` | `running` · `ended` |
| `seats` | See below |
| `ending` | An [outcome](../glossary.md#outcome) (game), closed (social) or aborted; set when the status becomes `ended` |
| event log | Owned by the episode; append-only |

**Invariants**

- Events are only appended; `seq` is contiguous from 1.
- State changes only through the module's `apply`.
- Module, [ruleset version](../glossary.md#ruleset-version) and seed never change after creation.
- `ended` has exactly one [ending](../glossary.md#ending). A game module's outcome is the module's own: the core stores it without looking inside.
- `aborted` is never an outcome; for a game module it signals a bug.
- A [linked episode](../glossary.md#linked-episode)'s [canon](../glossary.md#canon) flag follows its match; it has none of its own.
- The canon flag cannot change once any reflection has read this episode or an episode linked to it.

### Seat (entity inside Episode)

| Field | Notes |
| --- | --- |
| `seatId` | |
| `contestantId` | Reference into Casting |
| `displayName` | What the [players](../glossary.md#player) call the seat |
| `agentKind` | `ai` · `human` · `scripted` · `recorded` (recorded is planned) |
| `binding` | The model binding, snapshotted at episode start (AI seats): provider, model ID, effort |
| `notebookRevision` | The revision whose [pinned memory](../glossary.md#pinned-memory) was loaded (AI seats). Planned |

**Invariants**

- An AI contestant can only be seated under a binding with a recorded yes (ADR 18). Planned: consent isn't recorded yet.
- [Team](../glossary.md#team), [abilities](../glossary.md#ability) and alive status are *not* fields: they are derived from setup and later events.
- The dead never act: [requests](../glossary.md#request) are only sent to seats the module considers active.

### Value objects

| Value object | Holds |
| --- | --- |
| `EventEnvelope` | `id`, `episodeId`, `seq`, `at { round, phase }`, `audience`, the module's own event |
| `Audience` | `seats: "all" \| SeatId[]`, `spectator: boolean` |
| `Request` | `requestId`, `kind`, `seat`, `schema`, shuffled options, [cap](../glossary.md#cap) position, and on a repair attempt why the first answer was rejected |
| `CapPosition` | Where a request sits within a cap ("[bidding round](../games/werewolf/glossary.md#bidding-round) 2 of 3"), stated in the prompt |
| `Action` | The validated answer: `seat`, `requestId`, its `form` (the module's fields), and whether the [form](../glossary.md#form) is the request's fallback |
| `Ending` | `outcome` (the module's own, opaque to the core) · `closed { reason }` · `aborted { reason }` |
| `RulesetVersion`, `Seed` | |

### Conversation (entity inside episode state)

Built today: a conversation is a `conversationId` on the floor and [utterance](../glossary.md#utterance) events, and its [floor rule](../glossary.md#floor-rule); a module keeps whatever else it needs in its own state. The full entity below is planned.

| Field | Notes |
| --- | --- |
| `id`, `kind` | The kind maps to the module's floor rule (for example `day-discussion`, `wolf-meeting`, `hangout`) |
| `participants`, `audience` | |
| `cap` | Bidding rounds, exchanges, or a turn budget |
| `policy` | The current floor policy |
| `modifiers` | The ordered priority modifiers |
| `utterances` | Each with speaker, text and `mentions` |
| `pendingHands` | Raised hands not yet granted or closed |

**Invariants**

- The policy is one the module's floor rule allows for this conversation kind.
- The policy changes only if the floor rule is switchable, only through a [host command](../glossary.md#host-command), and only between floor decisions (ADR 12).
- On a switch, every pending hand is either carried over (to a policy that uses [bids](../glossary.md#bid)) or closed, each with an event (ADR 14).
- Every `floor_granted` event records the active policy and whether a tie was broken by lot. Its breakdown (each raw bid and each modifier's contribution, ADR 13) is filled only where the module lets bids be seen; Werewolf keeps bids private, so its breakdown is empty and each raw bid is in that bidder's `bid_placed`.

### Modules and mechanics

- **ModuleDefinition** (the contract): `id`, `kind` (game or social), `rulesetVersion`, `parseConfig`, `setup`, `initialState`, `apply`, `nextPhase`, `phases`, `isActive`, `checkEnd`, `closing`, `floorRules`, `rulesText`. Not an entity: modules are code, identified by `moduleId + rulesetVersion`.
- **Mechanics** (shared, pure, imported by modules): floor policies, generic priority modifiers, [vote](../games/werewolf/glossary.md#vote) tally. Module-specific modifiers live in their module; none is built yet.

### Host

The participant who answers floor requests without being a seat: the [operator](../glossary.md#operator) in a social episode, or an automatic [host](../glossary.md#host) in a headless run. Every approval, denial and policy switch it makes is an event.

## Memory

Planned: nothing in this context is built yet.

### Notebook (aggregate root, one per contestant)

| Field | Notes |
| --- | --- |
| `contestantId` | |
| edit log | Append-only edits: session, `seq`, operation (`create`, `str_replace`, `insert`, `delete`, `rename`), path, content |
| current files | A fold over the edit log |

**Invariants**

- Edits are only appended; a revision is the `seq` of an edit and never changes meaning.
- Every path resolves inside the contestant's own notebook; anything else is refused.
- `pinned.md` stays under its size cap after every edit.
- Only reflection and compaction sessions write. Episodes only read (ADR 16).

### ReflectionSession (aggregate root)

| Field | Notes |
| --- | --- |
| `id`, `contestantId` | |
| `episodes` | The canon episodes being reflected on (a match and its linked episodes) |
| `status` | `running` · `completed` · `failed` |
| `startRevision`, `endRevision` | The notebook before and after |

**Invariants**

- Only ended, canon episodes can be reflected on.
- At most one completed reflection per contestant per episode.
- Starting a reflection locks the canon flag of the episodes it reads.

**CompactionSession** has the same shape, over notes instead of episodes.

### Value objects and read models

- **EvidenceRef**: `episodeId`, [round](../glossary.md#round) or day, optionally `seq`.
- **MatchRecord**: a projection of a canon episode's log. Everything is visible except private reasoning and telemetry. Read through archive tools; not stored separately (ADR 15).

## Casting

Planned. Today a contestant is an id on the seat, and the models a seat can take are listed in the CLI (`SEAT_MODELS`).

### Contestant (aggregate root)

```mermaid
classDiagram
  direction LR
  class Contestant {
    <<aggregate>>
  }
  class ModelBinding {
    <<entity>>
  }
  class CastingConsent {
    <<entity>>
  }
  Contestant "1" *-- "*" ModelBinding : bindings
  Contestant "1" *-- "*" CastingConsent : consents
  ModelBinding ..> CastingConsent : seatable only with a yes for its model ID
```

| Field | Notes |
| --- | --- |
| `id` | `opus`, `gemini`, `human`… |
| `kind` | `ai` · `human` |
| `displayName`, `family`, `tier` | Family and tier drive the visual identity |
| `bindings` | ModelBinding history (AI only) |
| `consents` | CastingConsent records (AI only) |

- **ModelBinding** (entity): provider, model ID, `validFrom`, `validTo`.
- **CastingConsent** (entity): the model ID that was asked, date, answer, conditions.

**Invariants**

- Identity never changes when a model is upgraded.
- At most one binding is current at any time.
- A binding is usable for seating only with a consent answered yes for that binding's model ID.

## Model Gateway

**ModelCall** (telemetry record): `requestId` or session ID, contestant, model ID, rendered prompt, raw reply, the model's own thinking text as its provider returned it (ADR 23: developers and analysts only, never an event), tokens, cost, latency, retries, validation result. Produced by both episodes and memory sessions. Linked to game events only by `requestId`.

## Playtesting

Planned.

- **Preset**: seat count, [role](../games/werewolf/glossary.md#role) mix, model mix, rule variants (including floor policy and modifiers).
- **PlaytestBatch** (aggregate root): preset, episodes, status. Every episode it starts is non-canon.
- **DesignerNote**: attached to an episode or a batch.

## Analytics (read model)

Analytics has no domain model of its own. It conforms to Play's published language and to telemetry, and is described in its own schema doc once that exists. Facts already promised by the decisions so far:

- every episode's ruleset version, module, canon flag and seed;
- for every seat, the model binding and [notebook revision](../glossary.md#notebook-revision) it played with (the basis for "does memory help?");
- for every floor grant: the policy and the tie-break; with each bid's `bid_placed`, the raw bids (and, once modifiers exist, each modifier's contribution and whether a bid was carried over from a raised hand);
- for every bid: the policy it was made under.
