# Handoff brief: build the C4 model in Structurizr

**Disposable.** Apply this brief, then delete it in the same change (`CLAUDE.md`, rule 7). Once `docs/workspace.dsl` exists, the DSL is the truth for structure, not this file.

## Goal

Create `docs/workspace.dsl` with C4 levels 1–3 for Imitation Games, plus scripts to view and validate it through Docker. The decisions behind every element are already recorded:

- [ADR 2](../architecture/adr/0002-onion-architecture-with-enforced-dependency-rules.md): rings and composition roots
- [ADR 12](../architecture/adr/0012-turn-taking-is-a-floor-policy-per-conversation.md): host channel, floor policies
- [ADR 15](../architecture/adr/0015-the-archive-is-the-event-log.md) and [ADR 16](../architecture/adr/0016-notebooks-are-event-sourced-in-a-separate-memory-db.md): stores
- [ADR 19](../architecture/adr/0019-containers.md): containers
- [ADR 20](../architecture/adr/0020-c4-model-in-structurizr-dsl.md): tooling and layout rules
- [Glossary](../glossary.md) for every name and description

If anything below contradicts an ADR, the ADR wins; stop and tell Carlos.

## Steps

1. **Check the tooling first.** Structurizr's tooling changed recently: the old Structurizr Lite and CLI images are retired in favour of a single `structurizr/structurizr` image, where the `local` command replaces Lite. Run `docker run --rm structurizr/structurizr help` and use the commands it lists for local viewing, validating and exporting. Don't use `structurizr/lite` or `structurizr/cli`, and don't install Java.
2. **Write `docs/workspace.dsl`** with the model and views below. Use auto-layout for every view. Pull in the ADRs (`!adrs architecture/adr`) and the docs (`!docs`), so the viewer shows the glossary, principles and domain model. Check the DSL reference for how the docs importer resolves paths and orders files. If it needs one folder holding only those docs, propose a file move to Carlos; never copy files (rule 1). Don't import `docs/handoff/`, `docs/legacy/` or `docs/research/`.
3. **Write the scripts** in `scripts/`, each a few lines, using the commands found in step 1:
   - `structurizr-local.sh`: mounts `docs/` and serves the viewer on `http://localhost:8080`.
   - `structurizr-validate.sh`: validates `docs/workspace.dsl` and exits non-zero on errors.
   - `structurizr-export-mermaid.sh` (optional): exports every view to `docs/diagrams/`, each file headed with a comment saying it is generated from `workspace.dsl` and must not be edited.
4. **Ignore the viewer's layout file**: add `docs/workspace.json` to `.gitignore` (ADR 20: commit it only once a view goes manual).
5. **Verify:** validation passes; the viewer shows all four views; the ADR list shows 22 decisions; the docs tab shows the glossary, principles and domain model.
6. **Delete this brief** and commit everything together with a message such as `docs: C4 model in Structurizr (ADR 20)`.

## Model

### People

| Identifier | Name | Description | Tags |
| --- | --- | --- | --- |
| `carlos` | Carlos | Plays as a contestant, spectates, hosts social episodes, runs playtests and memory sessions, analyses results | |
| `audience` | Stream audience | Watches Carlos's screen; never interacts with the system | External |

### Software systems

| Identifier | Name | Description | Tags |
| --- | --- | --- | --- |
| `imitationGames` | Imitation Games | Runs games and social episodes between AI models and Carlos, and keeps each contestant's memory across everything they play | |
| `anthropic` | Anthropic API | Claude Opus, Sonnet, Haiku | External, Model provider |
| `openai` | OpenAI API | ChatGPT | External, Model provider |
| `gemini` | Gemini API | Gemini | External, Model provider |
| `deepseek` | DeepSeek API | DeepSeek | External, Model provider |
| `obs` | Streaming software | e.g. OBS; captures the screen and broadcasts it | External |

### Containers (inside `imitationGames`)

| Identifier | Name | Technology | Description | Tags |
| --- | --- | --- | --- | --- |
| `webClient` | Web Client | TypeScript, Three.js, browser | Village scene and UI; renders projected events; sends seat actions and host commands | |
| `gameServer` | Game Server | Node, TypeScript | Runs live episodes and playtests; hosts the WebSocket (seat and host channels); serves the client bundle | |
| `cli` | CLI | Node, TypeScript | Headless episodes, playtest batches, reflection and compaction, analytics and notebook export | |
| `workbench` | Analytics Workbench | DuckDB, Python notebooks | Analysis and balance reports | |
| `matchDb` | Match DB | SQLite, WAL | Event logs, telemetry, episodes, contestants, full-text index | Database |
| `memoryDb` | Memory DB | SQLite | Append-only notebook edits, revisions, memory sessions | Database |
| `analyticsStore` | Analytics Store | Parquet | Fact and dimension tables, partitioned by module and date | Database |

### Relationships (levels 1 and 2)

| From | To | Description | Technology |
| --- | --- | --- | --- |
| carlos | webClient | Plays, spectates and hosts | Browser |
| carlos | cli | Runs playtests, memory sessions and exports | Terminal |
| carlos | workbench | Analyses results | |
| webClient | gameServer | Loads the bundle; receives projected events; sends seat actions and host commands | HTTP, WebSocket |
| gameServer | each model provider | Model calls | HTTPS/JSON |
| cli | each model provider | Model calls | HTTPS/JSON |
| gameServer | matchDb | Appends events and telemetry; reads episodes | |
| cli | matchDb | Appends events and telemetry; searches the archive | |
| gameServer | memoryDb | Reads pinned memory at episode start | Read-only |
| cli | memoryDb | Appends notebook edits during reflection and compaction | |
| cli | analyticsStore | Exports episode facts | Parquet |
| workbench | analyticsStore | Queries | DuckDB |
| workbench | matchDb | Reads | Read-only |
| obs | webClient | Captures the window | |
| audience | obs | Watches the stream | |

At level 1 these roll up into: Carlos uses Imitation Games; Imitation Games calls each provider; the streaming software captures Imitation Games; the audience watches the stream. Let Structurizr imply those relationships rather than writing them twice.

In the container view, the four providers may be placed in a `group "Model providers"` for readability.

### Components: Game Server (level 3)

Tag each component with its ring: `Ring: Domain`, `Ring: Application`, `Ring: Ports` or `Ring: Adapters` (ADR 2).

| Identifier | Name | Ring | Description |
| --- | --- | --- | --- |
| `gsEpisodeCore` | Episode core | Domain | Event envelope, audience, seat, the fold, the ModuleDefinition contract |
| `gsModules` | Modules | Domain | Game and social modules: rules, phases, events, floor rules, `checkEnd` |
| `gsMechanics` | Mechanics | Domain | Floor policies, priority modifiers, vote tally; pure, used by modules |
| `gsRunner` | Episode runner | Application | Runs phases, asks agents, appends events, enforces the safety limit |
| `gsProjections` | Projections | Application | SeatView, SpectatorView, MatchRecord, MatchLog |
| `gsPrompts` | Prompt renderer | Application | Renders a seat's view, rules text, pinned memory and the request into a prompt |
| `gsAgents` | Agents | Application | AI, human, scripted and recorded agents; the automatic host |
| `gsHostCommands` | Host command handler | Application | Checks host commands against the module's floor rule and emits floor events |
| `gsPorts` | Ports | Ports | Agent, ModelProvider, EventStore, NotebookReader, Clock, Rng |
| `gsProviders` | Provider adapters | Adapters | Anthropic, OpenAI, Gemini, DeepSeek: retries, rate limits, prompt caching, structured output |
| `gsEventStore` | SQLite event store | Adapters | Appends and reads events and telemetry |
| `gsMemoryReader` | Memory reader | Adapters | Reads pinned memory over a read-only connection |
| `gsTransport` | WebSocket transport | Adapters | Seat channel and host channel |
| `gsStatic` | Static file server | Adapters | Serves the built client |
| `gsRoot` | Composition root | Adapters | `apps/server/main.ts`: wires adapters into ports for each run mode |

Relationships:

| From | To | Description |
| --- | --- | --- |
| gsRunner | gsModules | Runs phases and checks the ending |
| gsModules | gsMechanics | Uses floor policies and the vote tally |
| gsModules | gsEpisodeCore | Implements the module contract |
| gsMechanics | gsEpisodeCore | Uses |
| gsRunner | gsAgents | Asks for actions |
| gsRunner | gsEventStore | Appends events (through the EventStore port) |
| gsAgents | gsPrompts | Renders prompts for AI agents |
| gsAgents | gsProviders | Calls models (through the ModelProvider port) |
| gsPrompts | gsProjections | Reads the seat's view |
| gsPrompts | gsMemoryReader | Reads pinned memory (through the NotebookReader port) |
| gsProjections | gsTransport | Sends projected events to the client |
| gsTransport | gsAgents | Delivers Carlos's seat actions to the human agent |
| gsTransport | gsHostCommands | Delivers host commands |
| gsHostCommands | gsRunner | Applies policy switches and approvals |
| gsRoot | gsPorts | Wires adapters into ports |
| gsEventStore | matchDb | Reads and writes |
| gsMemoryReader | memoryDb | Reads |
| gsProviders | each model provider | Model calls |
| webClient | gsTransport | WebSocket |
| webClient | gsStatic | Loads the bundle |

### Components: CLI (level 3)

| Identifier | Name | Ring | Description |
| --- | --- | --- | --- |
| `cliCommands` | Commands | Adapters | Entry points: run an episode headless, run a playtest batch, reflect, compact, export analytics, export notebooks |
| `cliCore` | Engine core | Application | The same core code as the Game Server's components (episode runner, modules, mechanics, projections, agents, prompt renderer), compiled into the CLI. Tag: `Shared core` |
| `cliPlaytests` | Playtest runner | Application | Runs batches from presets; every episode non-canon |
| `cliMemory` | Memory sessions | Application | Reflection and compaction sessions |
| `cliExporter` | Analytics exporter | Application | Turns event logs and telemetry into fact and dimension rows |
| `cliArchiveTools` | Archive tools | Application | `list_matches`, `read_match`, `search_archive`, `my_record_against` |
| `cliNotebookTools` | Notebook tools | Adapters | The six notebook commands over the Memory DB, with path safety |
| `cliProviders` | Provider adapters | Adapters | Same adapters as the Game Server |
| `cliEventStore` | SQLite event store | Adapters | Same adapter as the Game Server |
| `cliParquet` | Parquet writer | Adapters | Writes the analytics store |
| `cliRoot` | Composition root | Adapters | `apps/cli/main.ts` |

Relationships:

| From | To | Description |
| --- | --- | --- |
| cliCommands | cliPlaytests, cliMemory, cliExporter, cliCore | Starts |
| cliPlaytests | cliCore | Runs episodes |
| cliMemory | cliArchiveTools | Reads canon episodes |
| cliMemory | cliNotebookTools | Edits the contestant's notebook |
| cliMemory | cliProviders | Calls models |
| cliCore | cliProviders | Calls models |
| cliCore | cliEventStore | Appends events |
| cliArchiveTools | matchDb | Reads, including the full-text index |
| cliEventStore | matchDb | Reads and writes |
| cliNotebookTools | memoryDb | Appends edits |
| cliExporter | matchDb | Reads events and telemetry |
| cliExporter | cliParquet | Writes rows |
| cliParquet | analyticsStore | Writes |
| cliProviders | each model provider | Model calls |
| cliRoot | cliCommands | Wires |

Components can't belong to two containers, so the shared core is shown as one component in the CLI. Don't duplicate the Game Server's core components there.

## Views

| Key | Type | Scope | Title |
| --- | --- | --- | --- |
| `SystemContext` | System context | imitationGames | Imitation Games: system context |
| `Containers` | Container | imitationGames | Imitation Games: containers |
| `GameServerComponents` | Component | gameServer | Game Server: components |
| `CliComponents` | Component | cli | CLI: components |

All four use auto-layout.

## Styles

Choose a simple palette:

- `Person` uses the person shape.
- `Database` uses the cylinder shape.
- `External` is grey.
- Each ring tag gets its own colour, from domain (darkest) to adapters (lightest).
- `Shared core` gets a dashed border.

Keep the styles in the DSL; don't create a separate theme file.
