# Glossary

The vocabulary of Imitation Games. Code, docs and commit messages use these terms. A new domain term is added here before it is used in code.

Terms are grouped by bounded context (see the [domain model](architecture/domain-model.md)).

## Casting

**Contestant.** A persistent identity that plays and remembers: Opus, Sonnet, Haiku, ChatGPT, Gemini, DeepSeek, or Carlos. Identity is the model family and tier, never a version number. Lives forever.

**Model binding.** Which provider and model ID currently answer for an AI contestant (for example `opus → claude-opus-5-5`), with the dates it was valid. Upgrading a model creates a new binding; the contestant and its memory stay the same.

**Casting consent.** A model's recorded answer when asked whether it wants to be cast as a contestant: which model version was asked, when, its answer, and any conditions. Asked again when a contestant's binding moves to a new model version.

## Episodes and modules

**Module.** A plug-in the engine runs: its rules, phases, events, requests and ending check. There are two kinds: game modules and social modules. Modules plug into the core through one contract (`ModuleDefinition`).

**Game module.** A module whose episodes end with winners: Werewolf, Traitors, later Hunger Games or Monopoly.

**Social module.** A module whose episodes have no winners: a lobby, an aftermath, a hangout.

**Episode.** One run of a module, with its seed, config, ruleset version and canon flag. It is the unit the engine runs and the event log belongs to.

**Match.** An episode of a game module. Every match is an episode; not every episode is a match.

**Social episode.** An episode of a social module.

**Linked episode.** A social episode tied to a match: the lobby before it or the aftermath after it. It is a separate episode, not a phase of the match.

**Ruleset version.** The version of a module's rules, including every switch that changes play (role mix, caps, floor policy, priority modifiers). Stored on every episode so analysis compares like with like.

**Canon.** Whether an episode counts for memory. Canon episodes are visible to memory tools and trigger reflection. Non-canon episodes (playtests) still load pinned memory but are never written into it. The flag can be set after an episode ends and locks once reflection reads it.

**Ending.** How an episode ends: an outcome with winners (game modules), closed (social modules), or aborted.

**Outcome.** The ending of a match: the winning team and seats, and why they won.

**Aborted.** An episode stopped by the runner's safety limit or an error. It is never an outcome; for a game module it means a bug.

**Safety limit.** A hard cap on rounds (default 20) that a correct game never reaches. Hitting it aborts the episode and fails tests. It never appears in prompts.

## Play

**Seat.** A contestant's place in one episode. It records which model binding and which notebook revision the contestant played with. Team, abilities and being alive are not stored on the seat; they are state folded from events.

**Team.** Decides who wins (`village`, `wolves`). Game modules only.

**Ability.** Decides what a seat can do (`inspect`, `protect`, `kill`).

**Phase.** One step of an episode's flow (Night, Dawn, Vote). It reads state, asks agents and emits events.

**Round.** One cycle of phases (a night and a day in Werewolf).

**Cap.** A configurable maximum on a loop inside a phase, such as bidding rounds per discussion. Caps are part of the rules and are stated in prompts.

**Request.** A question to one seat, with a schema for the answer and a `requestId`.

**Action.** A seat's validated answer to a request.

**Form.** The structured fields of an action. Every action has up to three kinds of text: **reasoning** (seen only by that seat, plus developers and analysts), **aside** (seen only by the spectator) and **text** (said aloud to everyone).

**Night action.** An action that uses a seat's ability during the night (`kill`, `inspect`, later `protect`). Its form is reasoning, target and aside. Its effect on who lives takes effect at dawn, together with the other night actions; what it reveals, such as the seer's result, is given at once. The wolf meeting's messages are a conversation, not night actions.

**Agent.** Whatever answers requests for a seat: `AIAgent`, `HumanAgent`, `ScriptedAgent`, `RecordedAgent`.

## Conversation and floor

**Conversation.** A bounded exchange of talk inside a phase: its participants, its audience, its cap and its floor policy. Werewolf's day discussion, the wolf meeting and a whole hangout are each a conversation.

**Utterance.** One turn of speech in a conversation. Every utterance carries **mentions**: the seats it names or addresses.

**Floor.** The right to speak next in a conversation.

**Floor policy.** How the floor is given: **bid** (the highest bid speaks), **round-robin** (fixed order), **moderated** (seats raise hands and the host chooses) or **open** (everyone answers at once). Implemented once, in the shared mechanics package.

**Floor rule.** What a module permits for one kind of conversation: the allowed policies, the default, and whether the policy can be switched during the episode.

**Bid.** A seat's urgency to speak, on a scale shared by all modules (0–7). Each module writes its own description of every level.

**Raise hand.** A request for the floor. It always carries `{ bid, reason }`, under every policy.

**Priority modifier.** A rule that adjusts a bid before the floor is given (for example accused-boost, silence-boost, recency-penalty). Modifiers run in order, after the bid and before the tie-break.

**Host.** A participant who is not a seat and answers floor requests. In a social episode it can be Carlos; in a headless run it is automatic.

**Host command.** An instruction from the host at runtime: switch the floor policy, approve or deny a raised hand.

## Information flow

**Event.** An immutable fact in an episode's log, tagged with an audience.

**Audience.** Who may see an event during play: which seats, and whether the spectator does.

**Event log.** An episode's append-only list of events. Episode state is a fold over it.

**Telemetry.** How events were produced: rendered prompts, raw replies, tokens, cost, latency, retries, validation results. A separate stream, linked to requests by `requestId`.

**Projection.** A read of the event log for one consumer, passing only what that consumer may and needs to see: `SeatView`, `SpectatorView`, `MatchRecord`, `MatchLog`, `AnalyticsExporter`.

**Viewer.** Who a projection is for: a seat, the spectator, or the archive.

## Memory

**Archive.** Every canon episode's record as read through the `MatchRecord` projection, plus its full-text index. It is the event log seen after the fact, not a second store. It never contains private reasoning or telemetry.

**Notebook.** A contestant's own memory: markdown files it writes for itself. Stored as append-only edits in the Memory DB; the current notebook is a fold over its edits.

**Notebook revision.** A point in a notebook's history, identified by the sequence number of its last edit. Seats record the revision they played with.

**Pinned memory.** The small, size-capped `pinned.md` in each notebook, loaded into every episode prompt.

**Reflection.** A session after a canon episode in which a contestant reads the record with archive tools and updates its notebook.

**Compaction.** A session in which a contestant consolidates its notes into fewer, higher-level insights.

**Evidence reference.** A citation from a note back to the record, such as `(werewolf-041, day 2)`.

## Modes and testing

**Test.** A check that the software works, with scripted or recorded agents. Free, runs on every commit.

**Playtest.** A non-canon run with real models, to judge balance, design and fun.

**Preset.** A saved configuration for playtests: seat count, role mix, model mix, rule variants.

**Playtest batch.** A set of playtests run from one preset.

**Designer note.** Carlos's note attached to an episode or a batch.

**Rewatch.** Replaying a stored event log to the client. No agent is asked anything.

**Re-run.** Playing an episode again through the engine, with each seat answering from its recorded replies. A regression test.
