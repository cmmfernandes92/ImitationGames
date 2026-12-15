# Glossary

The vocabulary of Imitation Games. Code, docs and commit messages use these terms. A new domain term is added here before it is used in code. Each game's own terms are in its glossary: [Werewolf](games/werewolf/glossary.md), [Hunger Games](games/hunger-games/glossary.md).

Terms are grouped by bounded context (see the [domain model](architecture/domain-model.md)).

## Casting

### Operator

The [person](#person) who runs Imitation Games: starts [episodes](#episode), runs [playtests](#playtest) and [memory sessions](#memory-session), and may play as a [contestant](#contestant), spectate or [host](#host) [social episodes](#social-episode).

### Contestant

A persistent identity that plays and remembers: one AI model under its own name (Claude Opus, Gemini Carbon, Kimi Pro…), or a [person](#person). Upgrading the model to a newer version keeps the contestant and its memory; only its [model binding](#model-binding) changes. Lives forever.

### Person

A human who plays a [seat](#seat) or guides one as its [puppetmaster](#puppetmaster) ([guided seat](#guided-seat)): a cast member with an id, a display name, a pronoun and optional short names, and no [model binding](#model-binding) and no [mind](#mind). Real people can play or guide [canon](#canon) [episodes](#episode); test people can be canon only on scratch databases ([ADR 33](architecture/adr/0033-human-and-guided-seats-can-be-canon.md)).

### Model binding

Which provider and model ID currently answer for an AI [contestant](#contestant) (for example `opus → claude-opus-5-5`), with the dates it was valid. Upgrading a model creates a new binding; the contestant and its memory stay the same. Today a [seat](#seat)'s binding holds the provider, the model ID and the effort; the dated history is planned.

### Casting consent

A model's recorded answer when asked whether it wants to be cast as a [contestant](#contestant): which model version was asked, when, its answer, and any conditions. Asked again when a contestant's binding moves to a new model version. Recorded as a checked-in list beside the models a [seat](#seat) can take, and checked before an AI seat plays a [canon](#canon) [episode](#episode) (ADR 21).

## Episodes and modules

### Module

A plug-in the engine runs: its rules, [phases](#phase), [events](#event), [requests](#request) and [ending](#ending) check. There are two kinds: [game modules](#game-module) and [social modules](#social-module). Modules plug into the core through one contract (`ModuleDefinition`).

### Game module

A [module](#module) whose [episodes](#episode) end with winners: Werewolf and the Hunger Games, later Traitors or Monopoly.

### Social module

A [module](#module) whose [episodes](#episode) have no winners. There is one: the [town hall](#town-hall).

### Town hall

The [social module](#social-module) where [contestants](#contestant) [talk](games/hunger-games/glossary.md#talk) with each other and the [host](#host), [outside games](#outside-game). Its [kinds](social/town-hall/glossary.md#kind) are a [gathering](social/town-hall/glossary.md#gathering) and an [aftermath](social/town-hall/glossary.md#aftermath) (ADR 28). How it works is in the [town hall design](social/town-hall/design.md).

### Episode

One run of a [module](#module), with its seed, config, [ruleset version](#ruleset-version) and [canon](#canon) flag. It is the unit the engine runs and the [event log](#event-log) belongs to.

### Match

An [episode](#episode) of a [game module](#game-module). Every match is an episode; not every episode is a match.

### Social episode

An [episode](#episode) of a [social module](#social-module).

### Linked episode

A [social episode](#social-episode) tied to a [match](#match): the [aftermath](social/town-hall/glossary.md#aftermath) after it. It is a separate [episode](#episode), not a [phase](#phase) of the match. It follows its match's [canon](#canon) flag (ADR 11), and [reflection](#reflection) reads it together with its match (ADR 28).

### Ruleset version

The version of a [module](#module)'s rules, including every switch that changes play ([role](games/werewolf/glossary.md#role) mix, [caps](#cap), [floor policy](#floor-policy), [priority modifiers](#priority-modifier)). Stored on every [episode](#episode) so analysis compares like with like.

### Canon

Whether an [episode](#episode) counts for memory. Canon episodes are visible to memory tools and trigger [reflection](#reflection). Non-canon episodes ([playtests](#playtest)) still load each [contestant](#contestant)'s [mind](#mind) but are never written into it. The flag can be set when an episode starts or after it ends, and locks once a reflection reads it. Switching it on runs the same checks either way.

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

A [contestant](#contestant)'s place in one [episode](#episode). It records which [model binding](#model-binding) the contestant played with, which [notebook revision](#notebook-revision) it loaded, and — when it is a [guided seat](#guided-seat) — its [puppetmaster](#puppetmaster) (`puppetmaster`, [ADR 33](architecture/adr/0033-human-and-guided-seats-can-be-canon.md)). [Team](#team), [abilities](#ability) and being alive are not stored on the seat; they are state folded from [events](#event).

### Team

Decides who wins. [Game modules](#game-module) only; each game names its own teams (Werewolf's are in the [Werewolf glossary](games/werewolf/glossary.md#roles-and-teams)).

### Ability

Decides what a [seat](#seat) can do. Each game names its own (Werewolf's are the [kill](games/werewolf/glossary.md#kill), the check and the [protection](games/werewolf/glossary.md#protection)).

### Phase

One step of an [episode](#episode)'s flow. It reads state, asks [agents](#agent) and emits [events](#event). A game names its own (Werewolf's night, [dawn](games/werewolf/glossary.md#dawn), [day discussion](games/werewolf/glossary.md#day-discussion), [vote](games/werewolf/glossary.md#vote) and [last words](games/werewolf/glossary.md#last-words); the Hunger Games' [morning](games/hunger-games/glossary.md#morning), [talk](games/hunger-games/glossary.md#talk), [orders](games/hunger-games/glossary.md#orders), [resolution](games/hunger-games/glossary.md#resolution) and [night](games/hunger-games/glossary.md#night)).

### Round

One cycle of an [episode](#episode)'s [phases](#phase). A game defines its own (in Werewolf, a night and a day; in the Hunger Games, a [day](games/hunger-games/glossary.md#day)).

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

### Opens after the episode

Said of an [event](#event) that every [contestant](#contestant) may see once its [episode](#episode) has ended, though it was private during play: a game's private moves, such as the [wolves](games/werewolf/glossary.md#wolves)' chat or a [seer](games/werewolf/glossary.md#seer)'s check (ADR 27). Events are closed by default. [Confessionals](#confessional), asides and fields for the developers never open.

### Agent

Whatever answers [requests](#request) for a [seat](#seat): the AI agent, a scripted agent, or a human (today the CLI's terminal seat). A human agent over the Game Server's seat channel and a recorded agent for [re-runs](#re-run) are planned.

### Guided seat

An AI [seat](#seat) whose [puppetmaster](#puppetmaster) (`puppetmaster` on the seat) gives it a direction at the start of each night and each day ([ADR 22](architecture/adr/0022-human-and-guided-seats-in-the-terminal.md), [ADR 33](architecture/adr/0033-human-and-guided-seats-can-be-canon.md)). Each direction is appended as a `direction_given` [event](#event) visible to that seat and the spectator only (never opening after the [episode](#episode)). The model still plays its own seat, sees only its own view and writes its own answers; the other [players](#player) are told one player is guided, but not which.

### Puppetmaster

The [person](#person) who guides an AI [seat](#seat) ([guided seat](#guided-seat)) by giving it a direction at the start of each night and each day, recorded as `puppetmaster` on the seat ([ADR 33](architecture/adr/0033-human-and-guided-seats-can-be-canon.md)). Not to be confused with the client's [Director](#director).

### Listening seat

A [seat](#seat) in a [town hall](#town-hall) that is present and hears everything, but never speaks: it is never in the in-turn speaking order and the [host](#host) can never give it the [floor](#floor). Used on the Game Server for human seats until the seat channel (ADR 19) is built.

### Player

What prompts call a [seat](#seat), because that is what the model playing it is. The engine and the code say seat; everything a model reads says player. Rules that mention seats carry a player wording for this.

### Prompt kit

A [module](#module)'s words for AI [seats](#seat): its rules text, how each [event](#event) in a seat's view reads to that seat, and each [request](#request)'s instructions and answer schema. The prompt renderer in the core lays out the prompt; the prompt kit supplies the module's words. It sits beside the module contract, as scripted strategies do, not inside it.

### Cast note

The static paragraph at the start of every AI [seat](#seat)'s prompt saying who is at the table for that [episode](#episode): each [contestant](#contestant)'s or [person](#person)'s name, pronoun (`she/her`, `he/him`, `they/them`), model and maker (or that they are a human, not a model), and any short names they may be called when they hold a single seat (omitted when a contestant sits in more than one seat, so short names are never ambiguous). When a seat is a [guided seat](#guided-seat), the cast note says one [player](#player) is guided by a human [puppetmaster](#puppetmaster), without naming which. Because it is identical for every call in an episode, it sits in the cached prompt prefix.

### Spend cap

The most a run may spend on model calls. When recorded cost passes it, the [episode](#episode) is aborted, like the [safety limit](#safety-limit): an error, never a game [outcome](#outcome).

## Conversation and floor

### Conversation

A bounded exchange of talk inside a [phase](#phase): its participants, its audience, its [cap](#cap) and its [floor policy](#floor-policy). Werewolf's [day discussion](games/werewolf/glossary.md#day-discussion), the [wolf meeting](games/werewolf/glossary.md#wolf-meeting) and a whole [town hall](#town-hall) are each a conversation.

### Utterance

One turn of [speech](games/werewolf/glossary.md#speech) in a [conversation](#conversation). Every utterance carries **mentions**: the [seats](#seat) it names or addresses.

### Floor

The right to speak next in a [conversation](#conversation).

### Floor policy

How the [floor](#floor) is given: **[bid](#bid)** (the highest bid speaks), **round-robin** (fixed order; the [town hall](#town-hall) runs it once, as "[in turn](social/town-hall/glossary.md#in-turn)"), **moderated** (the [host](#host) chooses; in the town hall with no raised hands, ADR 28) or **open** (everyone answers at once). Bid, round-robin and moderated are built; open is planned.

### Floor rule

What a [module](#module) permits for one kind of [conversation](#conversation): the allowed policies, the default, and whether the policy can be switched during the [episode](#episode).

### Bid

A [seat](#seat)'s urgency to speak, on a scale shared by all [modules](#module) (0–7). Each module writes its own description of every level.

### Raise hand

A [request](#request) for the [floor](#floor). It always carries `{ bid, reason }`, under every policy.

### Priority modifier

A rule that adjusts a [bid](#bid) before the [floor](#floor) is given (for example accused-boost, silence-boost, recency-penalty). Modifiers run in order, after the bid and before the tie-break.

### Host

A participant who is not a [seat](#seat) and decides who speaks next in a [social episode](#social-episode): the [operator](#operator). It is asked only when no seat is being asked, and it may speak. There is no automatic host: an [episode](#episode) without one runs a [floor policy](#floor-policy) that needs none (ADR 28). In an [outside game](#outside-game), the host may send the seat messages, and pause or stop play, through the [screen harness](#screen-harness) (ADR 30).

### Host command

An instruction the [host](#host) sends unprompted: close the [episode](#episode), or switch the [floor policy](#floor-policy). It takes effect at the next [floor](#floor) decision (ADR 12).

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

A read of the [event log](#event-log) for one consumer, passing only what that consumer may and needs to see: `SeatView`, `SpectatorView`, `MatchLog` and `MatchRecord` (for the [archive](#archive)) are built; `AnalyticsExporter` is planned.

### Viewer

Who a [projection](#projection) is for: a [seat](#seat), the spectator, or the [archive](#archive) (through `MatchRecord`).

## Memory

Built: [notebooks](#notebook), [minds](#mind), [reflection](#reflection) from the CLI. Planned: [archive](#archive) search, [compaction](#compaction), [evidence references](#evidence-reference).

### Archive

Every [canon](#canon) [episode](#episode)'s record as read through the `MatchRecord` [projection](#projection): what a [contestant](#contestant)'s [seat](#seat) saw, plus every [event](#event) that [opens after the episode](#opens-after-the-episode). It is the [event log](#event-log) seen after the fact, not a second store. It never contains private reasoning, [telemetry](#telemetry), or another seat's [confessionals](#confessional), asides or developer-only fields. Its full-text search is planned.

### Notebook

A [contestant](#contestant)'s own memory: its [mind](#mind) plus any other files it chooses to keep, laid out as it likes. Stored as append-only edits in the Memory DB; the current notebook is a fold over its edits.

### Notebook revision

A point in a [notebook](#notebook)'s history, identified by the sequence number of its last edit. [Seats](#seat) record the revision they played with.

### Mind

The size-capped `mind.md` in each [notebook](#notebook), loaded into every [episode](#episode) prompt right after the rules. It is the only part of a notebook a [contestant](#contestant) sees while playing. Formerly called [pinned memory](#pinned-memory).

### Pinned memory

The old name of the [mind](#mind).

### Reflection

A [memory session](#memory-session) after a [canon](#canon) [episode](#episode) in which a [contestant](#contestant) reads the record with [archive](#archive) tools and updates its [notebook](#notebook), through its provider's native tool calls (ADR 26). The CLI runs one per contestant, several in parallel. If the session didn't touch the [mind](#mind), the contestant is asked once whether to finish anyway.

### Memory session

A session that writes a [notebook](#notebook): a [reflection](#reflection), or later a [compaction](#compaction). Only the CLI runs them (ADR 16).

### Compaction

A session in which a [contestant](#contestant) consolidates its notes into fewer, higher-level insights. Not built: contestants trim their own [mind](#mind) during [reflection](#reflection) when it nears its [cap](#cap).

### Evidence reference

A citation from a note back to the record, such as `(werewolf-041, day 2)`.

## Outside games

### Outside game

An [episode](#episode) of a game that Imitation Games doesn't run, such as Disco Elysium. The game's own program holds its rules and state. A [contestant](#contestant) plays it from screenshots of its window, through the [screen harness](#screen-harness) (ADR 30). A **turn** is one screenshot and one answer. A **move** is a key, a click, a double-click or a wait. Like every episode, it has an [event log](#event-log); the prototype doesn't have one yet.

### Screen harness

The container that plays an [outside game](#outside-game) for one [seat](#seat), on the machine that runs the game (ADR 30). It:
- takes each screenshot and asks the model;
- checks the answer and makes the move;
- appends the [episode](#episode)'s [events](#event);
- serves the [stream overlay](#stream-overlay)'s feed and the [host](#host)'s channel.

It lives in `apps/screen-harness` ([ADR 30](architecture/adr/0030-outside-games-are-played-from-the-screen-through-a-harness.md)).

### Turn note

The private note a [contestant](#contestant) writes with each move in an [outside game](#outside-game): what on the screen is worth remembering. It stays in the log the contestant rereads, and [viewers](#viewer) never see it. It is the private trail between turns that ADR 30 allows, not a reasoning field (ADR 23).

### Spoken line

A line a [contestant](#contestant) says aloud to [viewers](#viewer) during an [outside game](#outside-game), in its own voice and with captions. It is empty on most turns ([Disco Elysium's design](games/disco-elysium/design.md)). Unlike a [confessional](#confessional), it is part of the turn's answer.

### Log fold

The [contestant](#contestant)'s own summary of an [outside game](#outside-game) so far. Once the log grows long, the summary replaces all of it except the last entries (ADR 30). Not to be confused with [compaction](#compaction), which works on the [notebook](#notebook).

## Presentation

### Orb

A [contestant](#contestant)'s figure on screen: a floating stone sphere with two slit eyes. One per [seat](#seat), the same in every [module](#module).

### Stream overlay

A transparent page that the streaming software lays over an [outside game](#outside-game)'s window. It shows the [contestant](#contestant)'s [orb](#orb), turning to where it acts and speaking its [spoken lines](#spoken-line) with captions. It is a [viewer](#viewer) of the [episode](#episode)'s spectator [projection](#projection), fed by the [screen harness](#screen-harness), and separate from the web client (ADR 30).

### Look

What makes one [orb](#orb) different from another: its stone and its eyes. A [contestant](#contestant) keeps one Look across everything it plays.

### Cast record

Which [Look](#look) each [contestant](#contestant) has. Lives in the client for now.

### Nameplate

What is written over a [seat](#seat)'s [orb](#orb) in a [place](#place): the [contestant](#contestant)'s name and, under the name, the seat's [title](#title) once the [viewer](#viewer) has been shown what it is. It always faces the camera, never covers the orb, and leaves the foot of the picture to the subtitles. When the orb is gone the nameplate stays, fainter.

### Title

The second line of a [nameplate](#nameplate): a [mark](#mark) and a word for what the [seat](#seat) is in this game. Each [module](#module) chooses its own; Werewolf's are its [roles](games/werewolf/glossary.md#role).

### Mark

A small sign painted with a brush, drawn before the word of a [title](#title): Werewolf has one for each [role](games/werewolf/glossary.md#role).

### Place

A built 3D location an [episode](#episode) can be shown in: Werewolf's [village](games/werewolf/glossary.md#village), a [role](games/werewolf/glossary.md#role)'s house, the council ring. A place owns its scene graph and nothing else; the renderer, the camera and time belong to the stage.

### Stage

The client's one renderer, camera and post-processing, and the place it is showing.

### Stage kit

The shared 3D code every [module](#module)'s places are built from: [orbs](#orb), stone, fog, the camera rig, the room and prop builders. It knows no game.

### Bake recipe

A pure function that makes part of a [place](#place) from plain arguments and a seed: a texture, geometry, or the data a builder places things with. The same arguments always give the same bytes, so its result can be kept as a file and read back instead of made again (ADR 31).

### Asset store

The files that [bake recipes](#bake-recipe) have made, found by recipe and arguments. Each [module](#module) keeps a list of the entries its places use. An entry that is missing, or whose recipe has changed since, is made at load instead.

### Module manifest

The list of [asset store](#asset-store) entries a [module](#module)'s [places](#place) ask for, loaded once per [episode](#episode) so the client fetches only that module's baked files ([ADR 31](architecture/adr/0031-generated-assets-are-baked-from-recipes.md)).

### Shot

A named camera framing in a place.

### Moment

What a [beat](#beat)'s camera is about, named by the [presenter](#presenter): a [seat](#seat)'s aside, a [talk](games/hunger-games/glossary.md#talk), a [whisper](games/hunger-games/glossary.md#whisper) between two seats, a seat's [orders](games/hunger-games/glossary.md#orders). The [cinematographer](#cinematographer) films it.

### Coverage

How a [module](#module) films each kind of [moment](#moment): which subjects, from which side and height, how near, and how the camera moves while the [beat](#beat) lasts.

### Cinematographer

The shared client code that turns a [moment](#moment) into a camera move, following the [module](#module)'s [coverage](#coverage). It keeps the subjects whole and in sight, and the camera out of scenery and fog.

### Ambience

The loop of sound a place plays while it is shown. One place's fades into the next's.

### Line

Text shown (and later spoken) for one speaker: a [speech](games/werewolf/glossary.md#speech), a [vote](games/werewolf/glossary.md#vote) announcement, a [wolf](games/werewolf/glossary.md#wolf)'s message, an aside.

### Beat

One step of what the screen does: a place, with a shot, a line or an effect on the place. The [Director](#director) plays beats one at a time.

### Instant cut

Switching directly from one [place](#place) to another with no covering veil, once the next place has been arranged out of sight (`Beat.cut`).

### Arrange

What the [stage](#stage) does to a [place](#place) before showing it: it puts the place in a state, compiles what it will draw and draws it once out of sight, while the place on screen stays as it is. The [Director](#director) waits until the place is arranged, however long that takes ([ADR 34](architecture/adr/0034-no-place-is-shown-until-it-is-whole.md)).

### Settle

A [module](#module)'s function from the presented state to the effects that put one of its [places](#place) in that state at once. A place is [arranged](#arrange) with it, and set with it in a [catch-up](#catch-up). Required of every module that plays on the shared [stage](#stage) ([ADR 34](architecture/adr/0034-no-place-is-shown-until-it-is-whole.md)).

### Catch-up

Presenting many [events](#event) at once, with nothing animated, to reach a point: a seek, a reconnect or the start of a [rewatch](#rewatch). Only the place it ends in is shown, [settled](#settle) to the state at that point ([ADR 24](architecture/adr/0024-presentation.md), [ADR 34](architecture/adr/0034-no-place-is-shown-until-it-is-whole.md)).

### Named focus

The shared [stage](#stage)'s two-subject depth-of-field pass: a [beat](#beat) names up to two [seats](#seat) or place points, the [place](#place) resolves them in world space, and the stage softens the background around them.

### Cinematic beat

A [beat](#beat) marked `cinematic`, during which a [module](#module)'s standing overlay steps aside so the picture is unobstructed.

### Preview timeline

A temporary development control (`?timeline`) over the [Director](#director)'s public interface that adds pause, step, seek and speed to a [rewatch](#rewatch); not part of live play.

### Presenter

A [module](#module)'s function from its [events](#event) to [beats](#beat).

### Director

The client's only clock. It takes the received [events](#event) in order, asks the [presenter](#presenter) for their [beats](#beat), and plays them at watching pace. Before each change of [place](#place) it holds the picture until the next place is [arranged](#arrange).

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
