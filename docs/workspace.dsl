workspace "Imitation Games" "C4 levels 1-3. Decisions behind each element are in the ADRs (see ADR 19 and ADR 20). The model is the target: elements and relationships tagged Planned are not built yet." {

    configuration {
        scope softwaresystem
    }

    model {
        operator = person "Operator" "Runs the system: plays as a contestant, spectates, hosts social episodes, runs playtests and memory sessions, analyses results"
        audience = person "Stream audience" "Watches the operator's screen; never interacts with the system" "External"

        imitationGames = softwareSystem "Imitation Games" "Runs games and social episodes between AI models and a human player, and keeps each contestant's memory across everything they play" {
            !docs glossary.md
            !docs architecture/principles.md
            !docs architecture/domain-model.md
            !adrs architecture/adr

            webClient = container "Web Client" "The stage and UI: shows projected events as scenes at watching pace" "TypeScript, Three.js, Preact, browser" {
                wcRoot = component "Composition root" "main.ts: connects the feed, creates a Director per episode, ticks it every frame, plays the place's ambience" "" "Ring: Adapters"
                wcFeed = component "Feed client" "Holds the WebSocket and hands over each received message" "" "Ring: Adapters"
                wcDirector = component "Director" "The only clock: asks the presenter for each received event's beats and plays them one at a time; keeps the received and presented logs" "" "Ring: Adapters"
                wcStage = component "Stage" "One renderer, camera and composer; builds places and switches between them; implements the Director's stage interface" "" "Ring: Adapters"
                wcKit = component "Stage kit" "Orbs, stone, fog, the camera rig, post-processing, room and prop builders; knows no game" "" "Ring: Adapters"
                wcModules = component "Module presentations" "Per module, registered by module id: its presenter (events to beats), its places and assets" "" "Ring: Adapters"
                wcCast = component "Cast record" "Which Look each contestant's orb has" "" "Ring: Adapters"
                wcOverlay = component "Overlay" "Subtitles, cards and controls in HTML; implements the Director's screen interface" "" "Ring: Adapters"
                wcSound = component "Sound" "Plays an ambience loop, fading from one to the next" "" "Ring: Adapters"
                wcSeat = component "Seat and host controls" "Seat actions and host commands from the browser" "" "Ring: Adapters,Planned"
            }

            gameServer = container "Game Server" "Runs live episodes and playtests; hosts the WebSocket; serves the client bundle" "Node, TypeScript" {
                gsEpisodeCore = component "Episode core" "Event envelope, audience, seat, the fold, the module contract, the seeded RNG" "" "Ring: Domain"
                gsModuleRules = component "Module rules" "Per module: state, events, roles, setup, the ending check, rule texts" "" "Ring: Domain"
                gsModulePhases = component "Module phases" "Per module: the module definition, its phases and scripted strategies" "" "Ring: Application"
                gsPromptKits = component "Prompt kits" "Per module: how its requests, events and rules read to an AI seat; the answer schemas" "" "Ring: Application"
                gsMechanics = component "Mechanics" "Floor policies (bid and round-robin; moderated and open are planned), priority modifiers, vote tally; pure, used by modules" "" "Ring: Domain"
                gsRunner = component "Episode runner" "Runs phases, asks agents, appends events, checks the ending after every event, enforces the safety limit" "" "Ring: Application"
                gsProjections = component "Projections" "SeatView, SpectatorView, MatchLog" "" "Ring: Application"
                gsMatchRecord = component "MatchRecord projection" "A canon episode's record as the archive reads it" "" "Ring: Application,Planned"
                gsFeed = component "Episode feed" "The episode being shown, as each viewer may see it: a live one from the runner, or (temporary, ADR 24) a stored one read back from the event store" "" "Ring: Application"
                gsPrompts = component "Prompt renderer" "Renders the framing, rules, pinned notes, the seat's log and the request into a prompt" "" "Ring: Application"
                gsAgents = component "Agents" "The AI agent and scripted agents" "" "Ring: Application"
                gsPlannedAgents = component "Human and recorded agents" "The human agent over the seat channel, the recorded agent for re-runs, the automatic host" "" "Ring: Application,Planned"
                gsHostCommands = component "Host command handler" "Checks host commands against the module's floor rule and emits floor events" "" "Ring: Application,Planned"
                gsPorts = component "Ports" "Agent, ModelProvider, EventStore, Telemetry, Clock, EpisodeFeed" "" "Ring: Ports"
                gsProviders = component "Provider adapters" "Anthropic, OpenAI, Gemini, DeepSeek: structured output, prompt caching, retry after running out of room, time limits" "" "Ring: Adapters"
                gsEventStore = component "SQLite event store" "Appends and reads events and episodes" "" "Ring: Adapters"
                gsTelemetry = component "SQLite telemetry" "Records requests and model calls: prompts, replies, thinking, tokens, cost" "" "Ring: Adapters"
                gsMemoryReader = component "Memory reader" "Reads pinned memory over a read-only connection (NotebookReader port)" "" "Ring: Adapters,Planned"
                gsTransport = component "WebSocket transport" "Sends each viewer its projected events; the seat and host channels are planned" "" "Ring: Adapters"
                gsStatic = component "Static file server" "Serves the built client" "" "Ring: Adapters"
                gsRoot = component "Composition root" "apps/server/main.ts: wires adapters into ports for each run mode" "" "Ring: Adapters"
            }

            cli = container "CLI" "Headless episodes with AI, human or guided seats; playtest batches, reflection and compaction, analytics and notebook export are planned" "Node, TypeScript" {
                cliCommands = component "Commands" "The match command: a headless episode with scripted agents, a Haiku table with guests, or a named cast; a human or guided seat in the terminal" "" "Ring: Adapters"
                cliPlannedCommands = component "Planned commands" "Run a playtest batch, reflect, compact, export analytics, export notebooks" "" "Ring: Adapters,Planned"
                cliCore = component "Engine core" "The same core code as the Game Server's components (episode runner, module rules, phases and prompt kits, mechanics, projections, agents, prompt renderer), compiled into the CLI" "" "Ring: Application,Shared core"
                cliTerminalSeat = component "Terminal seat" "The human agent that answers in the terminal, and the guided seat's directions (human.ts, terminal-input.ts)" "" "Ring: Adapters"
                cliMatchLog = component "Txt match log" "Writes each match's log to data/logs, in the module's own wording" "" "Ring: Adapters"
                cliPlaytests = component "Playtest runner" "Runs batches from presets; every episode non-canon" "" "Ring: Application,Planned"
                cliMemory = component "Memory sessions" "Reflection and compaction sessions" "" "Ring: Application,Planned"
                cliExporter = component "Analytics exporter" "Turns event logs and telemetry into fact and dimension rows" "" "Ring: Application,Planned"
                cliArchiveTools = component "Archive tools" "list_matches, read_match, search_archive, my_record_against" "" "Ring: Application,Planned"
                cliNotebookTools = component "Notebook tools" "The six notebook commands over the Memory DB, with path safety" "" "Ring: Adapters,Planned"
                cliProviders = component "Provider adapters" "Same adapters as the Game Server" "" "Ring: Adapters"
                cliEventStore = component "SQLite event store" "Same adapter as the Game Server" "" "Ring: Adapters"
                cliTelemetry = component "SQLite telemetry" "Same adapter as the Game Server" "" "Ring: Adapters"
                cliParquet = component "Parquet writer" "Writes the analytics store" "" "Ring: Adapters,Planned"
                cliRoot = component "Composition root" "apps/cli/main.ts: parses the command, wires adapters into ports" "" "Ring: Adapters"
            }

            workbench = container "Analytics Workbench" "Analysis and balance reports" "DuckDB, Python notebooks" "Planned"
            matchDb = container "Match DB" "Event logs, telemetry, episodes; contestants and the full-text index are planned" "SQLite, WAL" "Database"
            memoryDb = container "Memory DB" "Append-only notebook edits, revisions, memory sessions" "SQLite" "Database,Planned"
            analyticsStore = container "Analytics Store" "Fact and dimension tables, partitioned by module and date" "Parquet" "Database,Planned"
        }

        group "Model providers" {
            anthropic = softwareSystem "Anthropic API" "Claude Fable, Opus, Sonnet, Haiku" "External,Model provider"
            openai = softwareSystem "OpenAI API" "GPT models" "External,Model provider"
            gemini = softwareSystem "Gemini API" "Gemini models" "External,Model provider"
            deepseek = softwareSystem "DeepSeek API" "DeepSeek models" "External,Model provider"
        }
        obs = softwareSystem "Streaming software" "e.g. OBS; captures the screen and broadcasts it" "External"

        # Level 2. Declared before the component relationships so Structurizr doesn't
        # imply duplicates of them. Level 1 relationships are implied from these.
        operator -> webClient "Plays, spectates and hosts" "Browser"
        operator -> cli "Runs matches; playtests, memory sessions and exports are planned" "Terminal"
        operator -> workbench "Analyses results" "Jupyter" "Planned"
        webClient -> gameServer "Loads the bundle; receives projected events" "HTTP, WebSocket"
        gameServer -> anthropic "Model calls" "HTTPS/JSON" "Planned"
        gameServer -> openai "Model calls" "HTTPS/JSON" "Planned"
        gameServer -> gemini "Model calls" "HTTPS/JSON" "Planned"
        gameServer -> deepseek "Model calls" "HTTPS/JSON" "Planned"
        cli -> anthropic "Model calls" "HTTPS/JSON"
        cli -> openai "Model calls" "HTTPS/JSON"
        cli -> gemini "Model calls" "HTTPS/JSON"
        cli -> deepseek "Model calls" "HTTPS/JSON"
        gameServer -> matchDb "Appends and reads events and episodes" "SQLite"
        cli -> matchDb "Appends events and telemetry" "SQLite"
        gameServer -> memoryDb "Reads pinned memory at episode start" "Read-only" "Planned"
        cli -> memoryDb "Reads notebooks; appends edits during reflection and compaction; exports notebooks" "SQLite" "Planned"
        cli -> analyticsStore "Exports episode facts" "Parquet" "Planned"
        workbench -> analyticsStore "Queries" "DuckDB" "Planned"
        workbench -> matchDb "Reads" "Read-only" "Planned"
        obs -> webClient "Captures the window" "Screen capture"
        audience -> obs "Watches the stream" "Video stream"

        # Level 3: Game Server
        gsRunner -> gsModulePhases "Runs phases" "Function call"
        gsRunner -> gsModuleRules "Folds events and checks the ending" "Function call"
        gsModulePhases -> gsModuleRules "Reads state; builds requests and events" "Function call"
        gsModulePhases -> gsMechanics "Uses floor policies and the vote tally" "Function call"
        gsModulePhases -> gsEpisodeCore "Implements the module contract" "Function call"
        gsModuleRules -> gsEpisodeCore "Uses events, audiences and seats" "Function call"
        gsMechanics -> gsEpisodeCore "Uses" "Function call"
        gsRunner -> gsAgents "Asks for actions" "Function call"
        gsRunner -> gsPlannedAgents "Asks for actions" "Function call" "Planned"
        gsRunner -> gsEventStore "Appends events (through the EventStore port)" "Function call"
        gsAgents -> gsPrompts "Renders prompts for AI agents" "Function call" "Planned"
        gsAgents -> gsProviders "Calls models (through the ModelProvider port)" "Function call" "Planned"
        gsPrompts -> gsPromptKits "Takes the module's wording" "Function call"
        gsPrompts -> gsProjections "Reads the seat's view" "Function call"
        gsPrompts -> gsMemoryReader "Reads pinned memory (through the NotebookReader port)" "Function call" "Planned"
        gsMatchRecord -> gsEventStore "Reads canon episodes" "Function call" "Planned"
        gsRunner -> gsFeed "Publishes every event" "Function call"
        gsFeed -> gsProjections "Filters per viewer" "Function call"
        gsFeed -> gsTransport "Sends projected events to the client" "Function call"
        gsRoot -> gsEventStore "Reads a stored episode for the temporary rewatch" "Function call"
        gsTransport -> gsPlannedAgents "Delivers the human player's seat actions to the human agent" "Function call" "Planned"
        gsTransport -> gsHostCommands "Delivers host commands" "Function call" "Planned"
        gsHostCommands -> gsRunner "Applies policy switches and approvals" "Function call" "Planned"
        gsRoot -> gsPorts "Wires adapters into ports" "Function call"
        gsEventStore -> matchDb "Reads and writes" "SQLite"
        gsTelemetry -> matchDb "Writes telemetry" "SQLite" "Planned"
        gsRunner -> gsTelemetry "Records requests (through the Telemetry port)" "Function call" "Planned"
        gsAgents -> gsTelemetry "Records model calls (through the Telemetry port)" "Function call" "Planned"
        gsMemoryReader -> memoryDb "Reads" "SQLite" "Planned"
        gsProviders -> anthropic "Model calls" "HTTPS/JSON" "Planned"
        gsProviders -> openai "Model calls" "HTTPS/JSON" "Planned"
        gsProviders -> gemini "Model calls" "HTTPS/JSON" "Planned"
        gsProviders -> deepseek "Model calls" "HTTPS/JSON" "Planned"
        webClient -> gsStatic "Loads the bundle" "HTTP"

        # Level 3: Web Client
        wcFeed -> gsTransport "Receives projected events" "WebSocket"
        wcSeat -> gsTransport "Sends seat actions and host commands" "WebSocket" "Planned"
        wcRoot -> wcFeed "Connects; takes each received message" "Function call"
        wcRoot -> wcDirector "Hands it each received event; ticks it every frame" "Function call"
        wcRoot -> wcStage "Loads the module's places before the episode starts" "Function call"
        wcRoot -> wcSound "Plays the ambience the place being shown asks for" "Function call"
        wcDirector -> wcModules "Asks the module's presenter for beats" "Function call"
        wcDirector -> wcStage "Plays each beat's shot and effects (through its stage interface)" "Function call"
        wcDirector -> wcOverlay "Shows each beat's line (through its screen interface)" "Function call"
        wcStage -> wcModules "Builds the module's places" "Function call"
        wcStage -> wcKit "Uses the camera rig and post-processing" "Function call"
        wcModules -> wcKit "Builds places from" "Function call"
        wcModules -> wcCast "Looks up each seat's Look" "Function call"

        # Level 3: CLI
        cliRoot -> cliCommands "Parses" "Function call"
        cliCommands -> cliCore "Runs an episode" "Function call"
        cliCommands -> cliPlannedCommands "Will offer" "Function call" "Planned"
        cliPlannedCommands -> cliPlaytests "Starts" "Function call" "Planned"
        cliPlannedCommands -> cliMemory "Starts" "Function call" "Planned"
        cliPlannedCommands -> cliExporter "Starts" "Function call" "Planned"
        cliCore -> cliTerminalSeat "Asks the human or guided seat (through the Agent port)" "Function call"
        cliRoot -> cliMatchLog "Writes the log when the match ends" "Function call"
        cliPlaytests -> cliCore "Runs episodes" "Function call" "Planned"
        cliMemory -> cliArchiveTools "Reads canon episodes" "Function call" "Planned"
        cliMemory -> cliNotebookTools "Edits the contestant's notebook" "Function call" "Planned"
        cliMemory -> cliProviders "Calls models" "Function call" "Planned"
        cliCore -> cliProviders "Calls models" "Function call"
        cliCore -> cliEventStore "Appends events" "Function call"
        cliArchiveTools -> matchDb "Reads, including the full-text index" "SQLite" "Planned"
        cliEventStore -> matchDb "Reads and writes" "SQLite"
        cliTelemetry -> matchDb "Writes telemetry" "SQLite"
        cliCore -> cliTelemetry "Records requests and model calls" "Function call"
        cliNotebookTools -> memoryDb "Reads notebooks; appends edits" "SQLite" "Planned"
        cliExporter -> matchDb "Reads events and telemetry" "SQLite" "Planned"
        cliExporter -> cliParquet "Writes rows" "Function call" "Planned"
        cliParquet -> analyticsStore "Writes" "Parquet" "Planned"
        cliProviders -> anthropic "Model calls" "HTTPS/JSON"
        cliProviders -> openai "Model calls" "HTTPS/JSON"
        cliProviders -> gemini "Model calls" "HTTPS/JSON"
        cliProviders -> deepseek "Model calls" "HTTPS/JSON"
    }

    views {
        systemContext imitationGames "SystemContext" {
            title "Imitation Games: system context"
            include * audience
            autoLayout
        }

        container imitationGames "Containers" {
            title "Imitation Games: containers"
            include *
            autoLayout
        }

        component gameServer "GameServerComponents" {
            title "Game Server: components"
            include *
            autoLayout
        }

        component webClient "WebClientComponents" {
            title "Web Client: components"
            include *
            autoLayout
        }

        component cli "CliComponents" {
            title "CLI: components"
            include *
            autoLayout
        }

        styles {
            element "Element" {
                color #ffffff
            }
            element "Person" {
                shape Person
                background #08427b
            }
            element "Software System" {
                background #1168bd
            }
            element "Container" {
                background #438dd5
            }
            element "Database" {
                shape Cylinder
            }
            element "External" {
                background #999999
            }
            element "Ring: Domain" {
                background #0b3a53
            }
            element "Ring: Application" {
                background #1f6f9a
            }
            element "Ring: Ports" {
                background #5aa6cf
            }
            element "Ring: Adapters" {
                background #bfe0f2
                color #1b1b1b
            }
            element "Shared core" {
                border dashed
            }
            element "Planned" {
                border dotted
                opacity 45
            }
            relationship "Relationship" {
                dashed false
            }
            relationship "Planned" {
                dashed true
                opacity 45
            }
        }
    }

}
