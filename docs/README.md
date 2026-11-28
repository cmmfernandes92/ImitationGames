# Docs map

Each artefact owns one kind of truth. Others link to it instead of restating it.

| Artefact | Owns | Format | Enforced by | Status |
| --- | --- | --- | --- | --- |
| [Glossary](glossary.md) | The names: what each domain term means | Markdown | Code uses the same terms | Exists |
| [Principles](architecture/principles.md) | The design principles, each with how it is checked | Markdown | The tests and lint rules each principle names | Exists |
| [ADRs](architecture/adr/) | Each architecture decision: how the parts are built and connected, and the rules every part must obey | Markdown, adr-tools format, one file per decision | Review; immutable once Accepted | Exists (1–25 Accepted) |
| [Domain model](architecture/domain-model.md) | Bounded contexts, aggregates, invariants | Markdown + Mermaid | Invariants become property and unit tests | Exists |
| C4 model, [`workspace.dsl`](workspace.dsl) | People, systems, containers, components, relations | Structurizr DSL | DSL validation | Exists |
| Dependency rules | Ring boundaries | dependency-cruiser config | CI fails the build | Exists |
| Game designs, [`games/<game>/design.md`](games/werewolf/design.md) | One game's design: its intent, its rules and why | Markdown; the rule texts and their IDs live in code (`packages/modules/<game>/src/domain/ruleset.ts`) | [Phase](glossary.md#phase) tests cite rule IDs | Exists for Werewolf |
| [Models](models.md) | Which models can take a [seat](glossary.md#seat), how each provider is treated, what we measured | Markdown, a living document; prices and defaults live in code and are linked | Adapter and CLI tests | Exists |
| [Event](glossary.md#event) and [request](glossary.md#request) catalog | Every event type and its audience; every request schema | TypeScript unions + Zod in code; a table generated from them | Type checker, leak tests | In code; the generated table is pending |
| Data schemas | [Match](glossary.md#match) DB, Memory DB, analytics star schema | SQL migrations + schema docs | Migrations | Match DB tables are created in code; migrations, the Memory DB and the analytics schema are pending |
| [`vision/`](vision/) | Intent and vision: the dated all-in-one draft of 26 October 2026, keeping only what has no other home | Markdown | Never truth; ADRs, specs and code win | Exists |
| `research/` | Inputs: research findings | Markdown | Never truth | Copied in by hand |

The ADRs call the vision draft "the legacy draft" and ADR 1 places it at `docs/legacy/`. It now lives at [`vision/2026-10-26-vision-and-architecture.md`](vision/2026-10-26-vision-and-architecture.md); the ADRs are left as written.

## How decisions get made

An architecture decision is recorded as an ADR, and structure changes go into `workspace.dsl`. A game's design goes into its design document, and model settings and findings into `models.md`.
