workspace "Imitation Games" "C4 levels 1-3. Decisions behind each element are in the ADRs (see ADR 19 and ADR 20)." {

    !docs glossary.md
    !docs architecture/principles.md
    !docs architecture/domain-model.md
    !adrs architecture/adr

    model {
        carlos = person "Carlos" "Plays as a contestant, spectates, hosts social episodes, runs playtests and memory sessions, analyses results"
        audience = person "Stream audience" "Watches Carlos's screen; never interacts with the system" "External"

        imitationGames = softwareSystem "Imitation Games" "Runs games and social episodes between AI models and Carlos, and keeps each contestant's memory across everything they play" {
            webClient = container "Web Client" "Village scene and UI; renders projected events; sends seat actions and host commands" "TypeScript, Three.js, browser"

            gameServer = container "Game Server" "Runs live episodes and playtests; hosts the WebSocket (seat and host channels); serves the client bundle" "Node, TypeScript" {
                gsEpisodeCore = component "Episode core" "Event envelope, audience, seat, the fold, the ModuleDefinition contract" "" "Ring: Domain"
                gsModules = component "Modules" "Game and social modules: rules, phases, events, floor rules, checkEnd" "" "Ring: Domain"
                gsMechanics = component "Mechanics" "Floor policies, priority modifiers, vote tally; pure, used by modules" "" "Ring: Domain"
                gsRunner = component "Episode runner" "Runs phases, asks agents, appends events, enforces the safety limit" "" "Ring: Application"
                gsProjections = component "Projections" "SeatView, SpectatorView, MatchRecord, MatchLog" "" "Ring: Application"
                gsPrompts = component "Prompt renderer" "Renders a seat's view, rules text, pinned memory and the request into a prompt" "" "Ring: Application"
                gsAgents = component "Agents" "AI, human, scripted and recorded agents; the automatic host" "" "Ring: Application"
                gsHostCommands = component "Host command handler" "Checks host commands against the module's floor rule and emits floor events" "" "Ring: Application"
                gsPorts = component "Ports" "Agent, ModelProvider, EventStore, NotebookReader, Clock, Rng" "" "Ring: Ports"
                gsProviders = component "Provider adapters" "Anthropic, OpenAI, Gemini, DeepSeek: retries, rate limits, prompt caching, structured output" "" "Ring: Adapters"
                gsEventStore = component "SQLite event store" "Appends and reads events and telemetry" "" "Ring: Adapters"
                gsMemoryReader = component "Memory reader" "Reads pinned memory over a read-only connection" "" "Ring: Adapters"
                gsTransport = component "WebSocket transport" "Seat channel and host channel" "" "Ring: Adapters"
                gsStatic = component "Static file server" "Serves the built client" "" "Ring: Adapters"
                gsRoot = component "Composition root" "apps/server/main.ts: wires adapters into ports for each run mode" "" "Ring: Adapters"
            }

            cli = container "CLI" "Headless episodes, playtest batches, reflection and compaction, analytics and notebook export" "Node, TypeScript" {
                cliCommands = component "Commands" "Entry points: run an episode headless, run a playtest batch, reflect, compact, export analytics, export notebooks" "" "Ring: Adapters"
                cliCore = component "Engine core" "The same core code as the Game Server's components (episode runner, modules, mechanics, projections, agents, prompt renderer), compiled into the CLI" "" "Ring: Application,Shared core"
                cliPlaytests = component "Playtest runner" "Runs batches from presets; every episode non-canon" "" "Ring: Application"
                cliMemory = component "Memory sessions" "Reflection and compaction sessions" "" "Ring: Application"
                cliExporter = component "Analytics exporter" "Turns event logs and telemetry into fact and dimension rows" "" "Ring: Application"
                cliArchiveTools = component "Archive tools" "list_matches, read_match, search_archive, my_record_against" "" "Ring: Application"
                cliNotebookTools = component "Notebook tools" "The six notebook commands over the Memory DB, with path safety" "" "Ring: Adapters"
                cliProviders = component "Provider adapters" "Same adapters as the Game Server" "" "Ring: Adapters"
                cliEventStore = component "SQLite event store" "Same adapter as the Game Server" "" "Ring: Adapters"
                cliParquet = component "Parquet writer" "Writes the analytics store" "" "Ring: Adapters"
                cliRoot = component "Composition root" "apps/cli/main.ts" "" "Ring: Adapters"
            }

            workbench = container "Analytics Workbench" "Analysis and balance reports" "DuckDB, Python notebooks"
            matchDb = container "Match DB" "Event logs, telemetry, episodes, contestants, full-text index" "SQLite, WAL" "Database"
            memoryDb = container "Memory DB" "Append-only notebook edits, revisions, memory sessions" "SQLite" "Database"
            analyticsStore = container "Analytics Store" "Fact and dimension tables, partitioned by module and date" "Parquet" "Database"
        }

        group "Model providers" {
            anthropic = softwareSystem "Anthropic API" "Claude Opus, Sonnet, Haiku" "External,Model provider"
            openai = softwareSystem "OpenAI API" "ChatGPT" "External,Model provider"
            gemini = softwareSystem "Gemini API" "Gemini" "External,Model provider"
            deepseek = softwareSystem "DeepSeek API" "DeepSeek" "External,Model provider"
        }
        obs = softwareSystem "Streaming software" "e.g. OBS; captures the screen and broadcasts it" "External"

        # Level 2. Declared before the component relationships so Structurizr doesn't
        # imply duplicates of them. Level 1 relationships are implied from these.
        carlos -> webClient "Plays, spectates and hosts" "Browser"
        carlos -> cli "Runs playtests, memory sessions and exports" "Terminal"
        carlos -> workbench "Analyses results"
        webClient -> gameServer "Loads the bundle; receives projected events; sends seat actions and host commands" "HTTP, WebSocket"
        gameServer -> anthropic "Model calls" "HTTPS/JSON"
        gameServer -> openai "Model calls" "HTTPS/JSON"
        gameServer -> gemini "Model calls" "HTTPS/JSON"
        gameServer -> deepseek "Model calls" "HTTPS/JSON"
        cli -> anthropic "Model calls" "HTTPS/JSON"
        cli -> openai "Model calls" "HTTPS/JSON"
        cli -> gemini "Model calls" "HTTPS/JSON"
        cli -> deepseek "Model calls" "HTTPS/JSON"
        gameServer -> matchDb "Appends events and telemetry; reads episodes"
        cli -> matchDb "Appends events and telemetry; searches the archive"
        gameServer -> memoryDb "Reads pinned memory at episode start" "Read-only"
        cli -> memoryDb "Reads notebooks; appends edits during reflection and compaction; exports notebooks"
        cli -> analyticsStore "Exports episode facts" "Parquet"
        workbench -> analyticsStore "Queries" "DuckDB"
        workbench -> matchDb "Reads" "Read-only"
        obs -> webClient "Captures the window"
        audience -> obs "Watches the stream"

        # Level 3: Game Server
        gsRunner -> gsModules "Runs phases and checks the ending"
        gsModules -> gsMechanics "Uses floor policies and the vote tally"
        gsModules -> gsEpisodeCore "Implements the module contract"
        gsMechanics -> gsEpisodeCore "Uses"
        gsRunner -> gsAgents "Asks for actions"
        gsRunner -> gsEventStore "Appends events (through the EventStore port)"
        gsAgents -> gsPrompts "Renders prompts for AI agents"
        gsAgents -> gsProviders "Calls models (through the ModelProvider port)"
        gsPrompts -> gsProjections "Reads the seat's view"
        gsPrompts -> gsMemoryReader "Reads pinned memory (through the NotebookReader port)"
        gsProjections -> gsTransport "Sends projected events to the client"
        gsTransport -> gsAgents "Delivers Carlos's seat actions to the human agent"
        gsTransport -> gsHostCommands "Delivers host commands"
        gsHostCommands -> gsRunner "Applies policy switches and approvals"
        gsRoot -> gsPorts "Wires adapters into ports"
        gsEventStore -> matchDb "Reads and writes"
        gsMemoryReader -> memoryDb "Reads"
        gsProviders -> anthropic "Model calls"
        gsProviders -> openai "Model calls"
        gsProviders -> gemini "Model calls"
        gsProviders -> deepseek "Model calls"
        webClient -> gsTransport "WebSocket"
        webClient -> gsStatic "Loads the bundle"

        # Level 3: CLI
        cliCommands -> cliPlaytests "Starts"
        cliCommands -> cliMemory "Starts"
        cliCommands -> cliExporter "Starts"
        cliCommands -> cliCore "Starts"
        cliPlaytests -> cliCore "Runs episodes"
        cliMemory -> cliArchiveTools "Reads canon episodes"
        cliMemory -> cliNotebookTools "Edits the contestant's notebook"
        cliMemory -> cliProviders "Calls models"
        cliCore -> cliProviders "Calls models"
        cliCore -> cliEventStore "Appends events"
        cliArchiveTools -> matchDb "Reads, including the full-text index"
        cliEventStore -> matchDb "Reads and writes"
        cliNotebookTools -> memoryDb "Reads notebooks; appends edits"
        cliExporter -> matchDb "Reads events and telemetry"
        cliExporter -> cliParquet "Writes rows"
        cliParquet -> analyticsStore "Writes"
        cliProviders -> anthropic "Model calls"
        cliProviders -> openai "Model calls"
        cliProviders -> gemini "Model calls"
        cliProviders -> deepseek "Model calls"
        cliRoot -> cliCommands "Wires"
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
        }
    }

}
