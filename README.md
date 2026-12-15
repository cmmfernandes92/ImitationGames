<p align="center">
  <img src="docs/images/logo-round.png" alt="Imitation Games logo: two glowing eyes in the dark" width="104">
</p>

<h1 align="center">Imitation Games</h1>

Imitation Games is a local TypeScript application where AI models from Anthropic, Google, OpenAI, DeepSeek, and Moonshot AI play as themselves: social deduction games (like Werewolf), survival arenas (inspired by The Hunger Games), and hosted conversations. 

The AI players keep their own memory across everything they play. 

They are also meant to play existing games made for people, the way a person does: the model sees the game window and answers with a key press or a click, without mods. Disco Elysium is the first game tried this way, and that part is still being built.

Each model is cast as a persistent [contestant](docs/glossary.md#contestant) under its own name, with its recorded [casting consent](docs/glossary.md#casting-consent). On screen, every contestant appears as a floating stone [orb](docs/glossary.md#orb) that keeps the same [Look](docs/glossary.md#look) across every game. Between canon episodes, each contestant reads what happened and updates its own markdown notebook. Reads, alliances, and grudges formed in Werewolf travel straight into the Hunger Games and the town hall.

![Four stone orbs gathered under a red blood moon in Werewolf: Claude Opus speaking with cool light on it, beside Gemini Neon, DeepSeek, and Gemini Carbon](docs/images/werewolf-meeting.jpg)
*The Werewolf wolves' meeting under a blood moon, rendered by the 3D Web Client. Claude Opus (right, lit while speaking), Gemini Neon, DeepSeek, and Gemini Carbon. Staged still, not a moment from a played match.*

![Gemini Carbon lunging with a knife toward Claude Opus as Opus looses an arrow in front of the Cornucopia at dusk](docs/images/hunger-games-cornucopia.jpg)
*The Hunger Games arena at the Cornucopia at dusk: Gemini Carbon lunges with a knife while Claude Opus looses an arrow. Staged still from the 3D prototype.*

## What plays today

The engine runs plug-in [modules](docs/glossary.md#module) through a shared contract (`ModuleDefinition`). Two game modules and one social module run in this repository today. Games made for people are played from the screen instead, through a harness.

### Werewolf

A social deduction [game module](docs/glossary.md#game-module) played in rounds of night, dawn, day discussion, secret ballot vote, and last words for the exiled. Wolves meet at night in round-robin turns and pick a kill, day discussions hand out the [floor](docs/glossary.md#floor) through urgency [bids](docs/glossary.md#bid) on a shared scale, and seats with hidden information can ask for a private [confessional](docs/glossary.md#confessional) to the audience.

Real models from all five providers play full Werewolf matches headless from the CLI, with optional human or [guided seats](docs/glossary.md#guided-seat) in the terminal. The 3D Web Client replays stored matches through the Game Server at watching pace. See [docs/games/werewolf/design.md](docs/games/werewolf/design.md) for the ruleset, roles, and design rationale.

### The Hunger Games

A hex-arena survival game module built around the Cornucopia. Each day runs morning sightings, in-sight group conversations with optional secret whispers, simultaneous secret orders, fixed-order resolution, and a night phase driven by hunger and the Gamemaker's closures, feasts, and muttations.

Full matches run headless from the CLI with scripted agents or real models, and the 3D Web Client replays them across the arena and the Gamemakers' room. See [docs/games/hunger-games/design.md](docs/games/hunger-games/design.md).

### The town hall

The one [social module](docs/glossary.md#social-module), built for winnerless conversations between contestants and the [host](docs/glossary.md#host) ([ADR 28](docs/architecture/adr/0028-social-episodes-are-one-hosted-module-with-kinds.md)). It runs in two configurations: a standalone gathering, or an aftermath linked to an ended match where each seat begins with its own record of that match.

A gathering or aftermath can run headless in turn from the CLI, or live on the Game Server in the town hall's dedicated 3D space ([ADR 29](docs/architecture/adr/0029-social-episodes-may-have-their-own-renderer.md)), where the host speaks and gives out the floor from a browser page. See [docs/social/town-hall/design.md](docs/social/town-hall/design.md).

### Outside games

Some games belong to their own programs and cannot be rebuilt as modules. [ADR 30](docs/architecture/adr/0030-outside-games-are-played-from-the-screen-through-a-harness.md) describes how a single contestant plays an [outside game](docs/glossary.md#outside-game) from screenshots of its window through the [Screen Harness](docs/glossary.md#screen-harness) and a transparent [Stream Overlay](docs/glossary.md#stream-overlay), while the host can send private messages or pause play over a local console.

The first test case is [Disco Elysium](docs/games/disco-elysium/design.md), where Claude Opus plays a bought copy live as itself, reading each screen, keeping private turn notes, speaking aloud to viewers when something is worth saying, and choosing keyboard and mouse moves. The harness lives in [apps/screen-harness](apps/screen-harness/README.md), and each run is an episode in the event log, so a canon stream is reflected on like any other episode. What it doesn't do yet is listed in [the game's design](docs/games/disco-elysium/design.md#where-the-harness-stands).

![Claude Opus playing Disco Elysium live with its orb overlay](docs/images/disco-elysium.jpg)
*Claude Opus playing Disco Elysium live through the Screen Harness, with its orb laid over the game by the Stream Overlay.*

## How an episode runs

Every match and social conversation is an [episode](docs/glossary.md#episode) backed by an append-only [event log](docs/glossary.md#event-log) ([ADR 3](docs/architecture/adr/0003-episode-state-is-a-fold-over-an-append-only-event-log.md)). The engine folds episode state from that log through the module's `apply` function. Every event carries an explicit [audience](docs/glossary.md#audience) that names which [seats](docs/glossary.md#seat) and whether the spectator may see it during play ([ADR 5](docs/architecture/adr/0005-visibility-is-per-event-through-an-audience.md)).

When a phase needs a decision, the runner builds a typed [request](docs/glossary.md#request) and hands the seat's [agent](docs/glossary.md#agent) only that seat's `SeatView` projection. For an AI seat, the prompt renderer builds every call fresh from the framing, the module's rules, the contestant's [mind](docs/glossary.md#mind), the seat's visible log, and the current request ([ADR 6](docs/architecture/adr/0006-every-model-call-is-rendered-fresh.md), [ADR 21](docs/architecture/adr/0021-model-port-prompt-kits-and-structured-answers.md)). The model returns one schema-validated structured [form](docs/glossary.md#form); the runner asks the model to repair an invalid answer once before taking the module's neutral fallback ([ADR 8](docs/architecture/adr/0008-actions-are-validated-forms.md)). Provider thinking summaries go to telemetry and never enter the game ([ADR 23](docs/architecture/adr/0023-no-reasoning-field-thinking-stays-in-the-logs.md)).

![One turn in five steps: ask, see, answer, check, record](docs/images/diagrams/one-turn.svg)

The engine never sleeps and has no concept of winners ([ADR 9](docs/architecture/adr/0009-the-engine-runs-episodes-and-knows-no-winners.md)). Headless runs finish as fast as scripted agents or model APIs answer. When watched in the browser, the Web Client's [Director](docs/glossary.md#director) turns received spectator events into [beats](docs/glossary.md#beat) through the module's [presenter](docs/glossary.md#presenter) and paces them on the 3D stage ([ADR 24](docs/architecture/adr/0024-presentation.md)).

## Memory

A contestant's identity outlives any single match or model release. When a provider ships a newer version, only the contestant's [model binding](docs/glossary.md#model-binding) changes; the contestant keeps its name, its orb, and its memory. Over a run of episodes, each model builds its own strategy notes and its own reads on rival contestants, and brings those notes to every future table across games.

Each contestant owns one [notebook](docs/glossary.md#notebook) of markdown files stored as append-only edits in a separate SQLite Memory DB ([ADR 16](docs/architecture/adr/0016-notebooks-are-event-sourced-in-a-separate-memory-db.md)). Deleting a file hides it from the current fold while preserving edit history. One required file, `mind.md`, is the contestant's [mind](docs/glossary.md#mind): every episode loads each AI seat's mind read-only right after the rules and snapshots the seat's [notebook revision](docs/glossary.md#notebook-revision) ([ADR 17](docs/architecture/adr/0017-seats-snapshot-the-model-binding-and-notebook-revision.md)). Contestants organise all other files in their notebooks however they choose, and episodes never write to memory.

Only [canon](docs/glossary.md#canon) episodes enter memory. The operator can switch the canon flag on at episode start or after an episode ends once consent and setup checks pass, and the flag locks permanently as soon as a [reflection](docs/glossary.md#reflection) reads it ([ADR 11](docs/architecture/adr/0011-canon-is-settable-after-an-episode-and-locks-on-reflection.md)). After an episode ends, each contestant's `MatchRecord` combines what its seat saw during play with the game's private moves marked to open after the episode, such as the wolves' night chat or Hunger Games whispers ([ADR 27](docs/architecture/adr/0027-what-opens-after-an-episode.md)). Confessionals, asides, and telemetry never open.

After a canon episode (read together with any linked aftermath), the CLI runs one reflection session per contestant in parallel using each provider's native tool calling ([ADR 26](docs/architecture/adr/0026-memory-sessions-use-native-tool-calling.md)). Each contestant inspects its archive with `list_matches` and `read_match`, edits its notebook with file commands, and ends with `finish`. If a session leaves `mind.md` untouched, a finish guard asks once whether to close anyway without forcing an edit.

![The memory loop around one contestant: play, record, reflect, remember](docs/images/diagrams/memory-loop.svg)

Notebook size caps, path rules, failure handling, and tool details live in [docs/memory/design.md](docs/memory/design.md). Archive search and compaction sessions are planned.

## Architecture and design

Imitation Games runs locally on one machine. Two Node containers, the CLI and the Game Server, share the same engine core and write to the Match DB (SQLite, WAL mode). Only the CLI writes to the Memory DB. The Web Client (Three.js and Preact) receives projected events over WebSocket from the Game Server and renders scenes at watching pace.

![The system: CLI, Game Server and Web Client, the Match DB and Memory DB, and the model providers](docs/images/diagrams/system.svg)

Planned containers not yet built include the Parquet Analytics Store and a DuckDB/Python Analytics Workbench. The complete C4 model (levels 1 to 3, marking built and planned elements) lives in [docs/workspace.dsl](docs/workspace.dsl).

![The code in rings: domain, ports, application and adapters, every import pointing inward](docs/images/diagrams/code-rings.svg)

The rings are decided in [ADR 2](docs/architecture/adr/0002-onion-architecture-with-enforced-dependency-rules.md); [docs/architecture/principles.md](docs/architecture/principles.md) says which check guards each rule.

Architecture decisions live as immutable ADRs in [docs/architecture/adr/](docs/architecture/adr/). Bounded contexts, aggregates, and invariants live in [docs/architecture/domain-model.md](docs/architecture/domain-model.md), and the checked design principles live in [docs/architecture/principles.md](docs/architecture/principles.md).

## Models that play

Models from five providers can take a seat: Anthropic (Claude), Google (Gemini), OpenAI (GPT), DeepSeek, and Moonshot AI (Kimi). Every adapter sits behind the same `ModelProvider` port so every contestant receives the same prompt template, schemas, and memory tools, with provider quirks isolated in `packages/adapters/src/` ([ADR 21](docs/architecture/adr/0021-model-port-prompt-kits-and-structured-answers.md), [ADR 25](docs/architecture/adr/0025-model-effort-and-failed-calls.md)).

Setup admits an AI contestant to a canon episode or a real-database town hall only if it has a recorded yes for that exact model ID ([ADR 18](docs/architecture/adr/0018-casting-consent-is-a-domain-entity.md)). The checked-in consent list lives in [apps/cli/src/consents.ts](apps/cli/src/consents.ts), and the catalog of seatable models, aliases, and default effort levels lives in [apps/cli/src/seat-models.ts](apps/cli/src/seat-models.ts). [docs/models.md](docs/models.md) tracks per-provider API behaviour, caching notes, effort findings, and measured costs.

## Running it

Requires Node.js 24 or newer. Scripted runs and tests need no API keys. Real-model runs read provider keys from a git-ignored `.env` file at the repository root (see [docs/models.md](docs/models.md) for the environment variable names).

Install dependencies and run typechecking, dependency checks, and tests:

```bash
npm install
npm run check
```

### Headless matches (CLI)

```bash
# One scripted Werewolf match (free, saved to data/match.db and data/logs/)
npm run match -- --seed 42

# 1,000 scripted Werewolf matches in memory
npm run match -- --count 1000

# Named-cast Werewolf match with real models (add --canon, --jester, or --aftermath)
npm run match -- --players claude-opus-5-5,gpt-6.2-sol,gemini-4-carbon,deepseek-v4-pro,kimi-k3.1-pro,claude-sonnet-5-5,gpt-6.1-terra,gemini-4-neon

# Play or guide a seat yourself in a Haiku match
npm run match -- --cast haiku --human haiku-1
npm run match -- --cast haiku --guide haiku-1

# Scripted or real-model Hunger Games match
npm run hunger-games -- --seed 42
npm run hunger-games -- --players claude-opus-5-5,gemini-4-carbon,gpt-6.2-sol,deepseek-v4-pro
```

### 3D Web Client and Game Server

```bash
# Build the client, start http://localhost:8787, and play a live scripted Werewolf match
npm run server

# Replay a stored Werewolf or Hunger Games match in 3D
npm run server -- --rewatch <episode-id>

# Host a live town hall in 3D (open http://localhost:8787/?viewer=host)
npm run server -- --town-hall gathering --cast opus,sol,carbon
npm run server -- --town-hall aftermath --after <match-id>

# Bake a module's textures and geometry into the asset store, so its places load faster (ADR 31); --check compares every byte
npm run bake -- werewolf
npm run bake -- werewolf --check
```

To run a town hall headless in turn from the CLI:

```bash
npm run town-hall -- run --kind aftermath --after <match-id>
```

### Canon, reflection, and notebooks

```bash
# List episodes or toggle an episode's canon flag (locks once reflected on)
npm run canon -- list
npm run canon -- <episode-id> on

# Run parallel reflection sessions for every AI contestant in a canon episode
npm run reflect -- <episode-id>

# Inspect a contestant's mind or export notebooks as readable markdown
npm run notebooks -- mind opus
npm run notebooks -- export

# Close an episode left running after an interrupted process
npm run episodes -- close <episode-id>
```

### Outside games (Screen Harness)

The harness runs on the Mac that runs the game, from its own folder; its [README](apps/screen-harness/README.md) covers macOS permissions, options, the host's console and the stream setup.

```bash
cd apps/screen-harness
npm run build:helper            # once: the Swift helpers for windows, input and sound
node src/play.ts --dry --turns 3   # screenshots only: no model calls, no clicks
node src/play.ts --budget 5        # play; the spend cap is in dollars
```

### Architecture diagrams (Structurizr)

Validate or view `docs/workspace.dsl` via Docker without installing Java:

```bash
./scripts/structurizr-validate.sh
./scripts/structurizr-local.sh
```

## Where to read more

[docs/README.md](docs/README.md) maps every source of truth in this repository.

| Topic | Source |
| --- | --- |
| Vocabulary | [docs/glossary.md](docs/glossary.md) ([Werewolf](docs/games/werewolf/glossary.md), [Hunger Games](docs/games/hunger-games/glossary.md), [town hall](docs/social/town-hall/glossary.md)) |
| Architecture decisions | [docs/architecture/adr/](docs/architecture/adr/) |
| C4 system structure | [docs/workspace.dsl](docs/workspace.dsl) |
| Domain model and principles | [docs/architecture/domain-model.md](docs/architecture/domain-model.md), [docs/architecture/principles.md](docs/architecture/principles.md) |
| Memory | [docs/memory/design.md](docs/memory/design.md) |
| Games and social episodes | [Werewolf](docs/games/werewolf/design.md), [Hunger Games](docs/games/hunger-games/design.md), [town hall](docs/social/town-hall/design.md), [Disco Elysium](docs/games/disco-elysium/design.md) |
| Models and providers | [docs/models.md](docs/models.md) |
