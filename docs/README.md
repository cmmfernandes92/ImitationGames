# Docs map

Each artefact owns one kind of truth. Others link to it instead of restating it.

| Artefact | Owns | Format | Enforced by | Status |
| --- | --- | --- | --- | --- |
| [Glossary](glossary.md) | The names: what each domain term means | Markdown | Code uses the same terms | Exists |
| [Principles](architecture/principles.md) | The design principles, each with how it is checked | Markdown | The tests and lint rules each principle names | Exists |
| [ADRs](architecture/adr/) | Each architecture decision: how the parts are built and connected, and the rules every part must obey | Markdown, adr-tools format, one file per decision | Review; immutable once Accepted | Exists (1–34, all Accepted, the latest among them [outside games](architecture/adr/0030-outside-games-are-played-from-the-screen-through-a-harness.md), [baked assets](architecture/adr/0031-generated-assets-are-baked-from-recipes.md), [the Casting package](architecture/adr/0032-the-casting-context-is-a-package-of-its-own.md), [canon human and guided seats](architecture/adr/0033-human-and-guided-seats-can-be-canon.md) and [whole places before showing](architecture/adr/0034-no-place-is-shown-until-it-is-whole.md)) |
| [Domain model](architecture/domain-model.md) | Bounded contexts, aggregates, invariants | Markdown + Mermaid | Invariants become property and unit tests | Exists |
| C4 model, [`workspace.dsl`](workspace.dsl) | People, systems, containers, components, relations | Structurizr DSL | DSL validation | Exists |
| Dependency rules | Ring boundaries | dependency-cruiser config | CI fails the build | Exists |
| Game designs, `games/<game>/design.md` ([Werewolf](games/werewolf/design.md), [Hunger Games](games/hunger-games/design.md), [Disco Elysium](games/disco-elysium/design.md)) | One game's design: its intent, its rules and why | Markdown; the rule texts and their IDs live in code (`packages/modules/<game>/src/domain/ruleset.ts`; an [outside game](glossary.md#outside-game)'s rules text lives in its harness's prompt) | [Phase](glossary.md#phase) tests cite rule IDs | Exists for Werewolf and the Hunger Games; for Disco Elysium, the first [outside game](glossary.md#outside-game) (ADR 30) |
| [Social module](glossary.md#social-module) designs, `social/<module>/design.md` ([town hall](social/town-hall/design.md)) | One social module's design: its kinds, how the [floor](glossary.md#floor) is given, what the prompts say, and why | Markdown; the rule texts and their IDs live in code (`packages/modules/<module>/src/domain/ruleset.ts`) | Phase tests cite rule IDs | Exists for the [town hall](glossary.md#town-hall) |
| [Memory design](memory/design.md) | How [contestants](glossary.md#contestant)' memory works: the [notebook](glossary.md#notebook) and its [mind](glossary.md#mind), what [episodes](glossary.md#episode) load, [reflection](glossary.md#reflection), [canon](glossary.md#canon) and consent | Markdown | The memory package's tests | Exists |
| [Models](models.md) | Which models can take a [seat](glossary.md#seat), how each provider is treated, what we measured | Markdown, a living document; prices and defaults live in code and are linked | Adapter and CLI tests | Exists |
| [Event](glossary.md#event) and [request](glossary.md#request) catalog | Every event type and its audience; every request schema | TypeScript unions + Zod in code; a table generated from them | Type checker, leak tests | In code; the generated table is pending |
| Data schemas | [Match](glossary.md#match) DB, Memory DB, analytics star schema | SQL migrations + schema docs | Migrations | Match DB and Memory DB tables are created in code, with columns added in place for older databases; migrations and the analytics schema are pending |
| `research/` | Inputs: research findings | Markdown | Never truth | Copied in by hand |

The ADRs mention "the legacy draft" (ADR 1 places it at `docs/legacy/`): the dated vision draft of 26 October 2026. It was retired from the repository on 8 December 2026; the ADRs are left as written.

## How decisions get made

An architecture decision is recorded as an ADR, and structure changes go into `workspace.dsl`. A game's or social module's design goes into its design document, and model settings and findings into `models.md`.
