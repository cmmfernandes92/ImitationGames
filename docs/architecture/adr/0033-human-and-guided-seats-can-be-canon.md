# 33. Human and guided seats can be canon

Date: 2026-12-09

## Status

Accepted (2026-12-10)

Partly supersedes [ADR 22](0022-human-and-guided-seats-in-the-terminal.md) (canon, the human's name, and the guided-seat marker).

## Context

Imitation Games wants real [people](../../glossary.md#person) to join [canon](../../glossary.md#canon) [matches](../../glossary.md#match) as [players](../../glossary.md#player) or as [puppetmasters](../../glossary.md#puppetmaster) of [guided seats](../../glossary.md#guided-seat), so AI [contestants](../../glossary.md#contestant) experience and remember playing with humans and guided peers.

Doing so imposes four constraints:

- **Identity integrity in memory.** AI contestants retain lasting memories of other contestants by name across canon [episodes](../../glossary.md#episode) (ADR 15, ADR 16). If a human played under a model's name, other models would attribute the human's play to that model permanently.
- **Complete [event](../../glossary.md#event) records.** A canon episode's [event log](../../glossary.md#event-log) must be the full record of what each seat experienced (ADR 3, ADR 5) so [reflection](../../glossary.md#reflection) (ADR 16) and analytics see every input to a guided seat's decisions, while keeping directions private from other seats (ADR 27).
- **Clear cast membership and testing isolation.** Real people who join canon episodes must be identifiable cast members, distinct from test identities used during development, which must never write into real [notebooks](../../glossary.md#notebook) under `data/`.
- **Information isolation at the terminal.** A human player or [puppetmaster](../../glossary.md#puppetmaster) watching a live match at the terminal must never see another seat's secret [role](../../glossary.md#role) before the end-of-match reveal (principle 3, ADR 22).

## Decision

- **People as cast members.** Each human player or puppetmaster is a [person](../../glossary.md#person) (`{ id, displayName, test?: true }`): a cast member with no [model binding](../../glossary.md#model-binding) and no [mind](../../glossary.md#mind). Until `@ig/casting` (ADR 32, Proposed) exists, the table lives in the CLI (`apps/cli/src/people.ts`) alongside `SEAT_MODELS`, with `test-human` and `test-puppetmaster` for testing.
- **A human always plays as themselves, under their own name, canon or not.** `--human <person id>` seats that person as `{ seatId: seatIdOf(displayName), contestantId: person.id, displayName: person.displayName, agentKind: "human" }` (adding a seat in `--players` matches, where total player count includes the human; replacing one un-swapped Haiku seat in `--cast haiku` so the table stays at eight). [Cast notes](../../glossary.md#cast-note) name the human explicitly (for example, `"…and <Name> is a human, not a model."`), both in matches and in [town hall](../../glossary.md#town-hall) [aftermaths](../../social/town-hall/glossary.md#aftermath).
- **A guided seat records its puppetmaster on the [Seat](../../glossary.md#seat).** `Seat` gains an optional `puppetmaster?: ContestantId` naming the guiding person (`--guide <seat id>=<person id>`). The guided seat keeps its model, name and mind. ADR 22's rule of at most one `--human` or `--guide` per match stays.
- **Directions are core events (`direction_given`).** Core adds `direction_given { seat, text }`.
  - **[Audience](../../glossary.md#audience):** that seat and the spectator (`onlySeats([seat], { spectator: true })`), never another seat, and never [opening after the episode](../../glossary.md#opens-after-the-episode) (ADR 27), like [confessionals](../../glossary.md#confessional).
  - **Appending and reading:** the runner asks for a direction before a [request](../../glossary.md#request) to a seat with a `puppetmaster` and appends `direction_given` whenever non-empty text is given (blank / Enter appends nothing). The guided AI reads the direction from its [view](../../glossary.md#seatview) through the [module](../../glossary.md#module)'s [prompt kit](../../glossary.md#prompt-kit) (ADR 6); neither `AIAgent` nor `renderPrompt` takes a side-channel `direction` option. ADR 22's timing stays: asked on the seat's first action in a night or day, applying through the log until the next one.
- **Canon checks allow human and guided seats.** The guided-seat refusal is removed. For every human seat (`seat.agentKind === "human"`) and every puppetmaster (`seat.puppetmaster`), canon checks verify that the person is in the people table, and is not marked `test: true` unless every database is a scratch file outside `data/` (the same scratch exemption as model consent). Each contestant (AI or person) still holds at most one seat. Reflection reflects only AI seats; a guided AI's [MatchRecord](../../glossary.md#matchrecord) includes its own `direction_given` events because its seat saw them.
- **Role-safe terminal view.** The terminal's start line and per-event filtering live in `apps/cli/src/terminal-view.ts`. When a human or puppetmaster is at the terminal, the start line omits other seats' fixed [role](../../games/werewolf/glossary.md#role) pins (showing at most the [viewer](../../glossary.md#viewer)'s own pin, if fixed), and per-event output prints only `kit.describe` of events visible to that seat before `roles_revealed`.

## Consequences

- Human players and guided seats can participate in canon matches and aftermaths without corrupting AI contestants' memories or leaving unrecorded steering out of the event log.
- A guided AI sees its own directions in its reflection record and remembers having been guided; other seats never see them, during play or after.
- Test people (`test-human`, `test-puppetmaster`) allow full end-to-end testing of canon human and guided runs on scratch databases while being blocked from real databases.
- ADR 22's remaining rules (one `--human` or `--guide` per match, per-night/day direction timing, terminal human prompts, `--role` pins) stay in force.
