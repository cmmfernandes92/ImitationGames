# Glossary

The vocabulary of Imitation Games. Code, docs and commit messages use these terms. A new domain term is added here before it is used in code. Each game's own terms are in its glossary: [Werewolf](games/werewolf/glossary.md).

Terms are grouped by bounded context (see the [domain model](architecture/domain-model.md)).

## Casting

### Operator

The person who runs Imitation Games: starts [episodes](#episode), runs [playtests](#playtest) and memory sessions, and may play as a [contestant](#contestant), spectate or [host](#host) [social episodes](#social-episode).

### Contestant

A persistent identity that plays and remembers: Opus, Sonnet, Haiku, ChatGPT, Gemini, DeepSeek, or a human. Identity is the model family and tier, never a version number. Lives forever.

### Model binding

Which provider and model ID currently answer for an AI [contestant](#contestant) (for example `opus → claude-opus-5-5`), with the dates it was valid. Upgrading a model creates a new binding; the contestant and its memory stay the same. Today a [seat](#seat)'s binding holds the provider, the model ID and the effort; the dated history is planned.

### Casting consent

A model's recorded answer when asked whether it wants to be cast as a [contestant](#contestant): which model version was asked, when, its answer, and any conditions. Asked again when a contestant's binding moves to a new model version. Not recorded by the system yet.

## Episodes and modules

### Module

A plug-in the engine runs: its rules, [phases](#phase), [events](#event), [requests](#request) and [ending](#ending) check. There are two kinds: [game modules](#game-module) and [social modules](#social-module). Modules plug into the core through one contract (`ModuleDefinition`).

### Game module

A [module](#module) whose [episodes](#episode) end with winners: Werewolf, Traitors, later Hunger Games or Monopoly.

### Social module

A [module](#module) whose [episodes](#episode) have no winners: a lobby, an aftermath, a hangout.

### Episode

One run of a [module](#module), with its seed, config, [ruleset version](#ruleset-version) and [canon](#canon) flag. It is the unit the engine runs and the [event log](#event-log) belongs to.

### Match

An [episode](#episode) of a [game module](#game-module). Every match is an episode; not every episode is a match.

### Social episode

An [episode](#episode) of a [social module](#social-module).

### Linked episode

A [social episode](#social-episode) tied to a [match](#match): the lobby before it or the aftermath after it. It is a separate [episode](#episode), not a [phase](#phase) of the match.

### Ruleset version

The version of a [module](#module)'s rules, including every switch that changes play ([role](games/werewolf/glossary.md#role) mix, [caps](#cap), [floor policy](#floor-policy), [priority modifiers](#priority-modifier)). Stored on every [episode](#episode) so analysis compares like with like.

### Canon

Whether an [episode](#episode) counts for memory. Canon episodes are visible to memory tools and trigger [reflection](#reflection). Non-canon episodes ([playtests](#playtest)) still load [pinned memory](#pinned-memory) but are never written into it. The flag can be set after an episode ends and locks once reflection reads it.

### Ending

How an [episode](#episode) ends: an [outcome](#outcome) with winners ([game modules](#game-module)), closed ([social modules](#social-module)), or aborted.

### Outcome

The [ending](#ending) of a [match](#match): the winning [team](#team) and [seats](#seat), and why they won.

### Aborted

An [episode](#episode) stopped by the runner's [safety limit](#safety-limit) or an error. It is never an [outcome](#outcome); for a [game module](#game-module) it means a bug.

### Safety limit

A hard [cap](#cap) on [rounds](#round) (default 20) that a correct game never reaches. Hitting it aborts the [episode](#episode) and fails tests. It never appears in prompts.

## Play

### Seat

A [contestant](#contestant)'s place in one [episode](#episode). It records which [model binding](#model-binding) the contestant played with, and (once memory exists) which [notebook revision](#notebook-revision). [Team](#team), [abilities](#ability) and being alive are not stored on the seat; they are state folded from [events](#event).

### Team

Decides who wins. [Game modules](#game-module) only; each game names its own teams (Werewolf's are in the [Werewolf glossary](games/werewolf/glossary.md#roles-and-teams)).

### Ability

Decides what a [seat](#seat) can do. Each game names its own (Werewolf's are the [kill](games/werewolf/glossary.md#kill), the check and the [protection](games/werewolf/glossary.md#protection)).

### Phase

One step of an [episode](#episode)'s flow. It reads state, asks [agents](#agent) and emits [events](#event). A game names its own (Werewolf's night, [dawn](games/werewolf/glossary.md#dawn), [day discussion](games/werewolf/glossary.md#day-discussion), [vote](games/werewolf/glossary.md#vote) and [last words](games/werewolf/glossary.md#last-words)).

### Round

One cycle of an [episode](#episode)'s [phases](#phase). A game defines its own (in Werewolf, a night and a day).

### Cap

A configurable maximum on a loop inside a [phase](#phase), such as [bidding rounds](games/werewolf/glossary.md#bidding-round) per discussion. Caps are part of the rules and are stated in prompts.

### Request

A question to one [seat](#seat), with a schema for the answer and a `requestId`.

### Action

A [seat](#seat)'s validated answer to a [request](#request).

### Form

The structured fields of an [action](#action). Every action has up to three kinds of text: **reasoning** (seen only by that [seat](#seat), plus developers and analysts; AI seats don't write it, ADR 23), **aside** (seen only by the spectator) and **text** (said aloud to everyone).

### Confessional

A [seat](#seat)'s private word to the audience about its strategy: a [request](#request) of its own, answered with one free-text field, seen by that seat and the spectator, never by another seat (ADR 23). When a seat may give one is the game's design; in Werewolf, see [the Werewolf design](games/werewolf/design.md#confessionals) and its [granting rules](games/werewolf/glossary.md#granting-rule).

### Agent

Whatever answers [requests](#request) for a [seat](#seat): the AI agent, a scripted agent, or a human (today the CLI's terminal seat). A human agent over the Game Server's seat channel and a recorded agent for [re-runs](#re-run) are planned.

### Guided seat

An AI [seat](#seat) whose human director gives it a direction at the start of each night and each day. The model still plays its own seat, sees only its own view and writes its own answers; the other [players](#player) are told one player is guided, but not which.

### Player

What prompts call a [seat](#seat), because that is what the model playing it is. The engine and the code say seat; everything a model reads says player. Rules that mention seats carry a player wording for this.

### Prompt kit

A [module](#module)'s words for AI [seats](#seat): its rules text, how each [event](#event) in a seat's view reads to that seat, and each [request](#request)'s instructions and answer schema. The prompt renderer in the core lays out the prompt; the prompt kit supplies the module's words. It sits beside the module contract, as scripted strategies do, not inside it.

### Spend cap

The most a run may spend on model calls. When recorded cost passes it, the [episode](#episode) is aborted, like the [safety limit](#safety-limit): an error, never a game [outcome](#outcome).

## Conversation and floor

### Conversation

A bounded exchange of talk inside a [phase](#phase): its participants, its audience, its [cap](#cap) and its [floor policy](#floor-policy). Werewolf's [day discussion](games/werewolf/glossary.md#day-discussion), the [wolf meeting](games/werewolf/glossary.md#wolf-meeting) and a whole hangout are each a conversation.

### Utterance

One turn of [speech](games/werewolf/glossary.md#speech) in a [conversation](#conversation). Every utterance carries **mentions**: the [seats](#seat) it names or addresses.

### Floor

The right to speak next in a [conversation](#conversation).

### Floor policy

How the [floor](#floor) is given: **[bid](#bid)** (the highest bid speaks), **round-robin** (fixed order), **moderated** ([seats](#seat) [raise hands](#raise-hand) and the [host](#host) chooses) or **open** (everyone answers at once). Bid and round-robin are built, in the shared mechanics package; moderated and open are planned.

### Floor rule

What a [module](#module) permits for one kind of [conversation](#conversation): the allowed policies, the default, and whether the policy can be switched during the [episode](#episode).

### Bid

A [seat](#seat)'s urgency to speak, on a scale shared by all [modules](#module) (0–7). Each module writes its own description of every level.

### Raise hand

A [request](#request) for the [floor](#floor). It always carries `{ bid, reason }`, under every policy.

### Priority modifier

A rule that adjusts a [bid](#bid) before the [floor](#floor) is given (for example accused-boost, silence-boost, recency-penalty). Modifiers run in order, after the bid and before the tie-break.

### Host

A participant who is not a [seat](#seat) and answers [floor](#floor) [requests](#request). In a [social episode](#social-episode) it can be the [operator](#operator); in a headless run it is automatic.

### Host command

An instruction from the [host](#host) at runtime: switch the [floor policy](#floor-policy), approve or deny a raised hand.

## Information flow

### Event

An immutable fact in an [episode](#episode)'s log, tagged with an audience.

### Audience

Who may see an [event](#event) during play: which [seats](#seat), and whether the spectator does.

### Event log

An [episode](#episode)'s append-only list of [events](#event). Episode state is a fold over it.

### Telemetry

How [events](#event) were produced: rendered prompts, raw replies, tokens, cost, latency, retries, validation results. A separate stream, linked to [requests](#request) by `requestId`.

### Projection

A read of the [event log](#event-log) for one consumer, passing only what that consumer may and needs to see: `SeatView`, `SpectatorView` and `MatchLog` are built; `MatchRecord` (for the [archive](#archive)) and `AnalyticsExporter` are planned.

### Viewer

Who a [projection](#projection) is for: a [seat](#seat) or the spectator; the [archive](#archive) once `MatchRecord` exists.

## Memory

Nothing in this section is built yet.

### Archive

Every [canon](#canon) [episode](#episode)'s record as read through the `MatchRecord` [projection](#projection), plus its full-text index. It is the [event log](#event-log) seen after the fact, not a second store. It never contains private reasoning or [telemetry](#telemetry). Planned.

### Notebook

A [contestant](#contestant)'s own memory: markdown files it writes for itself. Stored as append-only edits in the Memory DB; the current notebook is a fold over its edits.

### Notebook revision

A point in a [notebook](#notebook)'s history, identified by the sequence number of its last edit. [Seats](#seat) record the revision they played with.

### Pinned memory

The small, size-capped `pinned.md` in each [notebook](#notebook), loaded into every [episode](#episode) prompt.

### Reflection

A session after a [canon](#canon) [episode](#episode) in which a [contestant](#contestant) reads the record with [archive](#archive) tools and updates its [notebook](#notebook).

### Compaction

A session in which a [contestant](#contestant) consolidates its notes into fewer, higher-level insights.

### Evidence reference

A citation from a note back to the record, such as `(werewolf-041, day 2)`.

## Presentation

### Orb

A [contestant](#contestant)'s figure on screen: a floating stone sphere with two slit eyes. One per [seat](#seat), the same in every [module](#module).

### Look

What makes one [orb](#orb) different from another: its stone and its eyes. A [contestant](#contestant) keeps one Look across everything it plays.

### Cast record

Which [Look](#look) each [contestant](#contestant) has. Lives in the client for now.

### Place

A built 3D location an [episode](#episode) can be shown in: Werewolf's [village](games/werewolf/glossary.md#village), a [role](games/werewolf/glossary.md#role)'s house, the council ring. A place owns its scene graph and nothing else; the renderer, the camera and time belong to the stage.

### Stage

The client's one renderer, camera and post-processing, and the place it is showing.

### Stage kit

The shared 3D code every [module](#module)'s places are built from: [orbs](#orb), stone, fog, the camera rig, the room and prop builders. It knows no game.

### Shot

A named camera framing in a place.

### Ambience

The loop of sound a place plays while it is shown. One place's fades into the next's.

### Line

Text shown (and later spoken) for one speaker: a [speech](games/werewolf/glossary.md#speech), a [vote](games/werewolf/glossary.md#vote) announcement, a [wolf](games/werewolf/glossary.md#wolf)'s message, an aside.

### Beat

One step of what the screen does: a place, with a shot, a line or an effect on the place. The [Director](#director) plays beats one at a time.

### Presenter

A [module](#module)'s function from its [events](#event) to [beats](#beat).

### Director

The client's only clock. It takes the received [events](#event) in order, asks the [presenter](#presenter) for their [beats](#beat), and plays them at watching pace.

### Received log / presented log

The [events](#event) the client has been sent, and the events the [Director](#director) has already played. The screen reads only the presented log.

### Contract

The types a [module](#module) publishes for its presentation (`@ig/<module>/contract`): its [events](#event) and the few names they use. The client imports nothing else from a module.

## Modes and testing

### Test

A check that the software works, with scripted or recorded [agents](#agent). Free, runs on every commit.

### Playtest

A non-canon run with real models, to judge balance, design and fun.

### Preset

A saved configuration for [playtests](#playtest): [seat](#seat) count, [role](games/werewolf/glossary.md#role) mix, model mix, rule variants. Planned.

### Playtest batch

A set of [playtests](#playtest) run from one [preset](#preset). Planned.

### Designer note

The [operator](#operator)'s note attached to an [episode](#episode) or a batch.

### Rewatch

Replaying a stored [event log](#event-log) to the client. No [agent](#agent) is asked anything.

### Re-run

Playing an [episode](#episode) again through the engine, with each [seat](#seat) answering from its recorded replies. A regression test. Planned.
