workspace "Imitation Games" "C4 levels 1-3. Decisions behind each element are in the ADRs (see ADR 19 and ADR 20). The model is the target: elements and relationships tagged Planned are not built yet. Those tagged Proposed come from ADRs still Proposed." {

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
                wcRoot = component "Composition root" "main.ts: connects the feed; looks up the module's presentation and casts the seats; per episode, creates the stage its presentation asks for (the shared stage, or a social episode's own, ADR 29), mounts the module's overlay and subtitle, and creates and ticks a Director, playing the place's ambience" "" "Ring: Adapters"
                wcFeed = component "Feed client" "Holds the WebSocket and hands over each received message" "" "Ring: Adapters"
                wcDirector = component "Director" "The only clock: asks the presenter for each received event's beats and plays them one at a time; keeps the received and presented logs" "" "Ring: Adapters"
                wcStage = component "Stage" "The shared stage: one renderer, camera and composer for the games' places; prepares, warms and arranges places out of sight before switching, photographs orb portraits and reports the camera view; implements the screen stage interface" "" "Ring: Adapters"
                wcHallStage = component "Town hall stage" "The town hall's space with its own renderer, camera rig and post stack (pmndrs postprocessing); seats the orbs in an arc; implements the screen stage interface (ADR 29)" "" "Ring: Adapters"
                wcKit = component "Stage kit" "Orbs, stone, fog, hex-cell volume fog, the camera rig, the cinematographer, post-processing (including named focus), portraits, HDR skies, land, nature, room and prop builders and their bake recipes; knows no game" "" "Ring: Adapters"
                wcModules = component "Module presentations" "Per module (Werewolf, Hunger Games, town hall), registered by module id: its presenter (events to beats), state settlement for catch-up, places, camera coverage, subtitle and standing overlay components, and assets" "" "Ring: Adapters"
                wcAssets = component "Asset store" "Reads baked textures and typed-array data by recipe and arguments from the episode's module manifest; makes what is missing or stale at load and releases buffers once used (ADR 31)" "" "Ring: Adapters"
                wcCast = component "Cast record" "Which Look each contestant's orb has" "" "Ring: Adapters"
                wcCasting = component "Casting" "@ig/casting (ADR 32), read as values: the cast record, the Look ids and the town hall's seating order" "" "Ring: Domain,Planned"
                wcOverlay = component "Overlay" "Subtitles, cards, status and controls in HTML; mounts the module's subtitle and standing overlay, bridging beat effects and state into it; implements the Director's screen interface" "" "Ring: Adapters"
                wcSound = component "Sound" "Plays an ambience loop, fading from one to the next; with voices on (a test), fetches each line's clip and plays it as its captions show" "" "Ring: Adapters"
                wcHost = component "Host page" "For the host viewer: the line box, TALK under each orb, close and switch, the optional chat history; live only while the phase waits on the host and the screen has caught up" "" "Ring: Adapters"
                wcSeat = component "Seat controls" "Seat actions from the browser" "" "Ring: Adapters,Planned"
            }

            gameServer = container "Game Server" "Runs live episodes and playtests; hosts the WebSocket; serves the client bundle" "Node, TypeScript" {
                gsEpisodeCore = component "Episode core" "Event envelope, audience, seat, the fold, the module contract, the seeded RNG" "" "Ring: Domain"
                gsModuleRules = component "Module rules" "Per module: state, events, roles, setup, the ending check, rule texts" "" "Ring: Domain"
                gsModulePhases = component "Module phases" "Per module: the module definition, its phases and scripted strategies" "" "Ring: Application"
                gsPromptKits = component "Prompt kits" "Per module: how its requests, events and rules read to an AI seat; the answer schemas" "" "Ring: Application"
                gsMechanics = component "Mechanics" "Floor policies (bid, round-robin and moderated; open is planned), priority modifiers, vote tally; pure, used by modules" "" "Ring: Domain"
                gsRunner = component "Episode runner" "Runs phases, asks agents, appends events, checks the ending after every event, enforces the safety limit" "" "Ring: Application"
                gsCasting = component "Casting" "@ig/casting (ADR 32): contestants, the models a seat can take and their default efforts, consents, the cast record and each Look's words; plain data" "" "Ring: Domain,Planned"
                gsProjections = component "Projections" "SeatView, SpectatorView, MatchLog, and MatchRecord: one contestant's record of a canon episode, what its seat saw plus what opens after the episode (ADR 27)" "" "Ring: Application"
                gsFeed = component "Episode feed" "The episode being shown, as each viewer may see it: a live one from the runner, or (temporary, ADR 24) a stored one read back from the event store" "" "Ring: Application"
                gsPrompts = component "Prompt renderer" "Renders the framing, rules, the contestant's mind, the seat's log and the request into a prompt" "" "Ring: Application"
                gsAgents = component "Agents" "The AI agent and scripted agents" "" "Ring: Application"
                gsPlannedAgents = component "Human and recorded agents" "The human agent over the seat channel, the recorded agent for re-runs" "" "Ring: Application,Planned"
                gsHostCommands = component "Host channel" "Holds the host request the phase waits on, checks the host's answers against the request's schema, queues the host's commands (Host port, ADR 28)" "" "Ring: Adapters"
                gsPorts = component "Ports" "Agent, Host, ModelProvider, EventStore, Telemetry, Clock, EpisodeFeed, NotebookReader; the prepared episode's type" "" "Ring: Ports"
                gsProviders = component "Provider adapters" "Anthropic, OpenAI, Gemini, DeepSeek, Kimi: structured output, prompt caching, retry after running out of room, time limits" "" "Ring: Adapters"
                gsEventStore = component "SQLite event store" "Appends and reads events and episodes" "" "Ring: Adapters"
                gsTelemetry = component "SQLite telemetry" "Records requests and model calls: prompts, replies, thinking, tokens, cost" "" "Ring: Adapters"
                gsTransport = component "WebSocket transport" "Sends each viewer its projected events; carries the host channel (viewer host); the seat channel is planned" "" "Ring: Adapters"
                gsStatic = component "Static file server" "Serves the built client, and the asset store's files (ADR 31)" "" "Ring: Adapters"
                gsVoices = component "Voices" "Text to speech for the screen (--voices; a test, no ADR yet): a line's caption chunks become one clip with timings, kept in data/voices and paid for once, within a per-run character budget; the key stays on the server" "" "Ring: Adapters"
                gsRoot = component "Composition root" "apps/server/main.ts: wires adapters into ports for each run mode: a scripted match, a stored rewatch, or a town hall prepared by the CLI" "" "Ring: Adapters"
            }

            cli = container "CLI" "Headless episodes with AI, human or guided seats; reflection and notebook export; playtest batches, compaction and analytics are planned" "Node, TypeScript" {
                cliCommands = component "Commands" "The match and hunger-games commands (headless episodes with scripted agents, a Haiku table with guests, or a named cast; a human or guided seat in the terminal; --canon; --aftermath), town-hall (prepares a town hall for the Game Server; runs a gathering or aftermath headless, in turn), reflect, canon, episodes close, and notebooks export" "" "Ring: Adapters"
                cliPlannedCommands = component "Planned commands" "Run a playtest batch, compact, export analytics" "" "Ring: Adapters,Planned"
                cliCore = component "Engine core" "The same core code as the Game Server's components (episode runner, module rules, phases and prompt kits, mechanics, projections, agents, prompt renderer), compiled into the CLI" "" "Ring: Application,Shared core"
                cliTerminalSeat = component "Terminal seat" "The human agent that answers in the terminal, and the guided seat's directions (human.ts, terminal-input.ts)" "" "Ring: Adapters"
                cliMatchLog = component "Txt match log" "Writes each match's log to data/logs, in the module's own wording" "" "Ring: Adapters"
                cliPlaytests = component "Playtest runner" "Runs batches from presets; every episode non-canon" "" "Ring: Application,Planned"
                cliMemory = component "Memory sessions" "Reflection sessions: the tool loop, the finish guard, failure rules, one session per contestant run in parallel (packages/memory); compaction is planned" "" "Ring: Application"
                cliExporter = component "Analytics exporter" "Turns event logs and telemetry into fact and dimension rows" "" "Ring: Application,Planned"
                cliArchiveTools = component "Archive tools" "list_matches and read_match over the MatchRecord, a match read with its aftermath and paged inside a round (ADR 28); search_archive and my_record_against are planned" "" "Ring: Application"
                cliNotebookTools = component "Notebook commands" "The six notebook commands as pure functions over a notebook's edits, with path safety and limits (packages/memory)" "" "Ring: Domain"
                cliMemoryStore = component "SQLite memory store" "The Memory DB: notebook edits and memory sessions; opened read-only to load minds at episode start (NotebookReader and NotebookStore ports)" "" "Ring: Adapters"
                cliProviders = component "Provider adapters" "Same adapters as the Game Server, plus native tool sessions for memory sessions (ADR 26)" "" "Ring: Adapters"
                cliEventStore = component "SQLite event store" "Same adapter as the Game Server" "" "Ring: Adapters"
                cliTelemetry = component "SQLite telemetry" "Same adapter as the Game Server" "" "Ring: Adapters"
                cliParquet = component "Parquet writer" "Writes the analytics store" "" "Ring: Adapters,Planned"
                cliRoot = component "Composition root" "apps/cli/main.ts: parses the command, wires adapters into ports" "" "Ring: Adapters"
            }

            screenHarness = container "Screen Harness" "Plays an outside game for one seat on the machine that runs the game: one screenshot and one move a turn, as keys and clicks; appends the episode's events; serves the stream overlay's feed and the host channel (ADR 30)" "Node, TypeScript; OS helpers" {
                shRoot = component "Composition root" "Wires adapters into ports for a run of one outside game" "" "Ring: Adapters"
                shLoop = component "Turn loop" "Each turn: capture, request, check the answer, wait for the game, make the move, only while the game holds the input focus; pauses, the spend cap, the stuck guard, saves; folds the log; knows no game" "" "Ring: Application"
                shGames = component "Game definitions" "Per outside game: key bindings, window, how it saves, rules text, answer form; its events come from the game's module package, which has no engine" "" "Ring: Domain"
                shPrompts = component "Prompt renderer" "Framing, rules and mind (cached), the episode's log, the screenshot last and uncached; the fold request" "" "Ring: Application"
                shProjections = component "Projections" "The seat's view and the spectator view of the episode's events" "" "Ring: Application,Planned"
                shOs = component "OS helpers" "Window capture, synthetic keys and clicks, on-device text recognition, the game's sound (screen capture and a sound classifier); on macOS" "Swift" "Ring: Adapters"
                shProviders = component "Provider adapters" "Same adapters as the Game Server, with image blocks in requests (ModelProvider port)" "" "Ring: Adapters"
                shSpeech = component "Speech adapter" "Spoken lines as clips with timed captions, from a text-to-speech provider" "" "Ring: Adapters"
                shEventStore = component "SQLite event store" "Same adapter as the Game Server; screenshots as files the events refer to" "" "Ring: Adapters"
                shTelemetry = component "SQLite telemetry" "Same adapter as the Game Server" "" "Ring: Adapters"
                shMemoryStore = component "Memory store (read-only)" "Loads the contestant's mind at the start (NotebookReader port)" "" "Ring: Adapters"
                shFeed = component "Overlay feed" "Serves the stream overlay and the spectator view's events (Server-Sent Events) to this machine only" "" "Ring: Adapters"
                shOperator = component "Host channel" "A page on the local network behind a secret token: the host's messages to the seat, pause, resume, save, stop" "" "Ring: Adapters"
            }
            streamOverlay = container "Stream Overlay" "A transparent page the streaming software lays over the game: the contestant's orb turning to where it acts and speaking its lines with captions; a viewer of the spectator view; reuses the web client's orb and caption code (ADR 30)" "TypeScript, Three.js, browser"
            workbench = container "Analytics Workbench" "Analysis and balance reports" "DuckDB, Python notebooks" "Planned"
            matchDb = container "Match DB" "Event logs, telemetry (including memory-session calls), episodes with their canon flag and, for a linked episode, its match; the full-text index is planned" "SQLite, WAL" "Database"
            memoryDb = container "Memory DB" "Append-only notebook edits and memory sessions" "SQLite" "Database"
            analyticsStore = container "Analytics Store" "Fact and dimension tables, partitioned by module and date" "Parquet" "Database,Planned"
        }

        group "Model providers" {
            anthropic = softwareSystem "Anthropic API" "Claude Fable, Opus, Sonnet, Haiku" "External,Model provider"
            openai = softwareSystem "OpenAI API" "GPT models" "External,Model provider"
            gemini = softwareSystem "Gemini API" "Gemini models" "External,Model provider"
            deepseek = softwareSystem "DeepSeek API" "DeepSeek models" "External,Model provider"
            kimi = softwareSystem "Kimi API" "Moonshot AI's Kimi models" "External,Model provider"
        }
        obs = softwareSystem "Streaming software" "e.g. OBS; captures the screen and broadcasts it" "External"
        outsideGame = softwareSystem "Outside game" "A game Imitation Games doesn't run, played untouched on the machine that runs the Screen Harness" "External"
        tts = softwareSystem "Text-to-speech provider" "e.g. ElevenLabs; contestants' spoken lines in their own voices" "External"

        # Level 2. Declared before the component relationships so Structurizr doesn't
        # imply duplicates of them. Level 1 relationships are implied from these.
        operator -> webClient "Plays, spectates and hosts" "Browser"
        operator -> cli "Runs matches and reflections; playtests and analytics exports are planned" "Terminal"
        operator -> workbench "Analyses results" "Jupyter" "Planned"
        webClient -> gameServer "Loads the bundle and baked assets; receives projected events; fetches voice clips when voices are on" "HTTP, WebSocket"
        gameServer -> anthropic "Model calls" "HTTPS/JSON"
        gameServer -> openai "Model calls" "HTTPS/JSON"
        gameServer -> gemini "Model calls" "HTTPS/JSON"
        gameServer -> deepseek "Model calls" "HTTPS/JSON"
        gameServer -> kimi "Model calls" "HTTPS/JSON"
        gameServer -> tts "Makes spoken lines when voices are on (--voices, a test with no ADR yet)" "HTTPS/JSON"
        cli -> anthropic "Model calls" "HTTPS/JSON"
        cli -> openai "Model calls" "HTTPS/JSON"
        cli -> gemini "Model calls" "HTTPS/JSON"
        cli -> deepseek "Model calls" "HTTPS/JSON"
        cli -> kimi "Model calls" "HTTPS/JSON"
        gameServer -> matchDb "Appends and reads events and episodes" "SQLite"
        cli -> matchDb "Appends events and telemetry" "SQLite"
        gameServer -> cli "Prepares a town hall through (cast, consent and canon checks, minds, an aftermath's records), printed as JSON" "Process"
        cli -> memoryDb "Reads minds at episode start; appends edits and sessions during reflection; exports notebooks" "SQLite"
        cli -> analyticsStore "Exports episode facts" "Parquet" "Planned"
        workbench -> analyticsStore "Queries" "DuckDB" "Planned"
        workbench -> matchDb "Reads" "Read-only" "Planned"
        obs -> webClient "Captures the window" "Screen capture"
        audience -> obs "Watches the stream" "Video stream"
        operator -> screenHarness "Starts runs; as the host, sends messages and commands through the host channel" "Terminal, HTTP"
        screenHarness -> outsideGame "Captures its window, presses keys and clicks, listens to its sound, saves" "OS screen capture and input events"
        screenHarness -> anthropic "Model calls with screenshots" "HTTPS/JSON"
        screenHarness -> openai "Model calls with screenshots" "HTTPS/JSON"
        screenHarness -> gemini "Model calls with screenshots" "HTTPS/JSON"
        screenHarness -> tts "Makes spoken lines" "HTTPS/JSON"
        screenHarness -> matchDb "Appends the episode's events and telemetry" "SQLite"
        screenHarness -> memoryDb "Reads the contestant's mind" "SQLite, read-only"
        streamOverlay -> screenHarness "Loads the page; follows the spectator view; fetches clips" "HTTP, Server-Sent Events"
        obs -> outsideGame "Captures the game window and its sound" "Screen capture"
        obs -> streamOverlay "Lays the overlay over the game" "Browser source"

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
        gsAgents -> gsPrompts "Renders prompts for AI agents" "Function call"
        gsAgents -> gsProviders "Calls models (through the ModelProvider port)" "Function call"
        gsPrompts -> gsPromptKits "Takes the module's wording" "Function call"
        gsPrompts -> gsProjections "Reads the seat's view" "Function call"
        gsRunner -> gsFeed "Publishes every event" "Function call"
        gsFeed -> gsProjections "Filters per viewer" "Function call"
        gsFeed -> gsTransport "Sends projected events to the client" "Function call"
        gsRoot -> gsEventStore "Reads a stored episode for the temporary rewatch" "Function call"
        gsTransport -> gsPlannedAgents "Delivers the human player's seat actions to the human agent" "Function call" "Planned"
        gsTransport -> gsHostCommands "Delivers the host's answers and commands" "Function call"
        gsTransport -> gsVoices "Asks for a line's clip; serves the clips" "Function call"
        gsRoot -> gsCasting "Reads model names for a rewatch" "Function call" "Planned"
        gsVoices -> tts "Makes clips with character timestamps" "HTTPS/JSON"
        gsRunner -> gsHostCommands "Asks the host what comes next; takes its commands (through the Host port)" "Function call"
        gsHostCommands -> gsTransport "Tells the host what the phase is waiting for" "Function call"
        gsRoot -> cliCommands "Runs town-hall prepare and reads the setup it prints" "Process"
        gsRoot -> gsPorts "Wires adapters into ports" "Function call"
        gsEventStore -> matchDb "Reads and writes" "SQLite"
        gsTelemetry -> matchDb "Writes telemetry" "SQLite"
        gsRunner -> gsTelemetry "Records requests (through the Telemetry port)" "Function call"
        gsAgents -> gsTelemetry "Records model calls (through the Telemetry port)" "Function call"
        gsProviders -> anthropic "Model calls" "HTTPS/JSON"
        gsProviders -> openai "Model calls" "HTTPS/JSON"
        gsProviders -> gemini "Model calls" "HTTPS/JSON"
        gsProviders -> deepseek "Model calls" "HTTPS/JSON"
        gsProviders -> kimi "Model calls" "HTTPS/JSON"
        webClient -> gsStatic "Loads the bundle" "HTTP"

        # Level 3: Web Client
        wcFeed -> gsTransport "Receives projected events; carries the host channel" "WebSocket"
        wcSound -> gsTransport "Asks for voice clips when voices are on" "HTTP"
        wcCast -> wcCasting "Takes each contestant's Look id and the spare order" "Function call" "Planned"
        wcHallStage -> wcCasting "Takes the seating order" "Function call" "Planned"
        wcSeat -> gsTransport "Sends seat actions" "WebSocket" "Planned"
        wcHost -> wcFeed "Sends the host's answers and commands through" "Function call"
        wcHost -> wcDirector "Reads whether everything received has been presented" "Function call"
        wcHost -> wcHallStage "Places TALK under each orb" "Function call"
        wcRoot -> wcHost "Shows for the host viewer" "Function call"
        wcRoot -> wcFeed "Connects; takes each received message" "Function call"
        wcRoot -> wcModules "Looks up the episode's presentation by module id" "Function call"
        wcRoot -> wcCast "Maps seats to Looks and voice assignments" "Function call"
        wcRoot -> wcOverlay "Mounts the module's overlay and subtitle; bridges beat effects, state, portraits and camera view" "Function call"
        wcRoot -> wcDirector "Hands it each received event; ticks it every frame" "Function call"
        wcRoot -> wcStage "Creates for a game; loads the module's places before the episode starts" "Function call"
        wcRoot -> wcHallStage "Creates for a town hall (ADR 29)" "Function call"
        wcDirector -> wcHallStage "Plays each beat's effects (through its stage interface)" "Function call"
        wcHallStage -> wcKit "Builds the orbs from" "Function call"
        wcRoot -> wcSound "Plays the ambience the place being shown asks for" "Function call"
        wcDirector -> wcSound "Asks for voice clips and tracks caption timings when voices are on" "Function call"
        wcDirector -> wcModules "Asks the module's presenter for beats, and its settle function when arranging a place or catching up" "Function call"
        wcDirector -> wcStage "Plays each beat's shot and effects, and arranges places out of sight before switching (through its stage interface)" "Function call"
        wcDirector -> wcOverlay "Shows each beat's line (through its screen interface)" "Function call"
        wcStage -> wcModules "Builds the module's places" "Function call"
        wcStage -> wcKit "Uses the camera rig, post-processing (including named focus and hex fog) and portraits" "Function call"
        wcModules -> wcKit "Builds places from" "Function call"
        wcModules -> wcCast "Reads Looks for stand-ins and miniatures" "Function call"
        wcModules -> wcAssets "Asks for baked results while building places" "Function call"
        wcKit -> wcAssets "Asks for baked results while building" "Function call"
        wcRoot -> wcAssets "Loads the module's manifest before the places are built" "Function call"
        wcAssets -> gsStatic "Fetches baked files" "HTTP"

        # Level 3: Screen Harness
        shRoot -> shLoop "Starts the run" "Function call"
        shLoop -> shGames "Reads the game's keys, window, saves, rules and answer form" "Function call"
        shLoop -> shPrompts "Renders each request and the fold request" "Function call"
        shPrompts -> shProjections "Reads the seat's view" "Function call" "Planned"
        shLoop -> shOs "Captures, acts, reads the screen's text, waits for the game's sound" "Process"
        shLoop -> shProviders "Calls models (through the ModelProvider port)" "Function call"
        shLoop -> shSpeech "Makes the turn's spoken line" "Function call"
        shLoop -> shEventStore "Appends the episode's events (through the EventStore port)" "Function call"
        shLoop -> shTelemetry "Records model calls (through the Telemetry port)" "Function call"
        shRoot -> shMemoryStore "Loads the mind (through the NotebookReader port)" "Function call"
        shLoop -> shFeed "Publishes every event" "Function call"
        shFeed -> shProjections "Filters for the spectator" "Function call" "Planned"
        shOperator -> shLoop "Queues messages to the seat; pauses, resumes, saves, stops" "Function call"
        shOs -> outsideGame "Screen capture, input events, audio capture" "OS"
        shProviders -> anthropic "Model calls" "HTTPS/JSON"
        shProviders -> openai "Model calls" "HTTPS/JSON"
        shProviders -> gemini "Model calls" "HTTPS/JSON"
        shSpeech -> tts "Makes clips with timestamps" "HTTPS/JSON"
        shEventStore -> matchDb "Appends events" "SQLite"
        shTelemetry -> matchDb "Writes telemetry" "SQLite"
        shMemoryStore -> memoryDb "Reads" "SQLite, read-only"
        streamOverlay -> shFeed "Loads the page and feed; fetches clips" "HTTP, Server-Sent Events"
        operator -> shOperator "As the host, sends messages and commands from another device" "HTTP, local network"

        # Level 3: CLI
        cliRoot -> cliCommands "Parses" "Function call"
        cliCommands -> cliCore "Runs an episode" "Function call"
        cliCommands -> cliPlannedCommands "Will offer" "Function call" "Planned"
        cliCommands -> cliMemory "Starts reflections" "Function call"
        cliCommands -> cliMemoryStore "Loads minds for AI seats; exports notebooks" "Function call"
        cliPlannedCommands -> cliPlaytests "Starts" "Function call" "Planned"
        cliPlannedCommands -> cliExporter "Starts" "Function call" "Planned"
        cliCore -> cliTerminalSeat "Asks the human or guided seat (through the Agent port)" "Function call"
        cliRoot -> cliMatchLog "Writes the log when the match ends" "Function call"
        cliPlaytests -> cliCore "Runs episodes" "Function call" "Planned"
        cliMemory -> cliArchiveTools "Reads canon episodes" "Function call"
        cliMemory -> cliNotebookTools "Edits the contestant's notebook" "Function call"
        cliMemory -> cliProviders "Runs tool sessions (ADR 26)" "Function call"
        cliMemory -> cliMemoryStore "Appends edits and session rows" "Function call"
        cliCore -> cliProviders "Calls models" "Function call"
        cliCore -> cliEventStore "Appends events" "Function call"
        cliArchiveTools -> cliEventStore "Reads canon episodes for the MatchRecord, locking each one it reads" "Function call"
        cliArchiveTools -> cliCore "Projects each canon episode through the MatchRecord" "Function call"
        cliCommands -> cliCore "Reads seat models, consents and Look words from @ig/casting (ADR 32)" "Function call" "Planned"
        cliMemory -> cliTelemetry "Records each turn (session_calls)" "Function call"
        cliCommands -> cliEventStore "Sets the canon flag, after the canon checks; closes an episode left running" "Function call"
        cliEventStore -> matchDb "Reads and writes" "SQLite"
        cliTelemetry -> matchDb "Writes telemetry" "SQLite"
        cliCore -> cliTelemetry "Records requests and model calls" "Function call"
        cliMemoryStore -> memoryDb "Reads and appends" "SQLite"
        cliExporter -> matchDb "Reads events and telemetry" "SQLite" "Planned"
        cliExporter -> cliParquet "Writes rows" "Function call" "Planned"
        cliParquet -> analyticsStore "Writes" "Parquet" "Planned"
        cliProviders -> anthropic "Model calls" "HTTPS/JSON"
        cliProviders -> openai "Model calls" "HTTPS/JSON"
        cliProviders -> gemini "Model calls" "HTTPS/JSON"
        cliProviders -> deepseek "Model calls" "HTTPS/JSON"
        cliProviders -> kimi "Model calls" "HTTPS/JSON"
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

        component screenHarness "ScreenHarnessComponents" {
            title "Screen Harness: components (ADR 30)"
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
            element "Proposed" {
                stroke #d08700
                strokeWidth 6
            }
            relationship "Relationship" {
                dashed false
            }
            relationship "Planned" {
                dashed true
                opacity 45
            }
            relationship "Proposed" {
                color #d08700
            }
        }
    }

}
