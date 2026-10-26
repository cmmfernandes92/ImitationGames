# Docs map

Each artefact owns one kind of truth. Others link to it instead of restating it.

| Artefact | Owns | Format | Enforced by | Status |
| --- | --- | --- | --- | --- |
| [Glossary](glossary.md) | The names: what each domain term means | Markdown | Code uses the same terms | Exists |
| [Principles](architecture/principles.md) | The design principles, each with how it is checked | Markdown | The tests and lint rules each principle names | Exists |
| [ADRs](architecture/adr/) | Each decision: context, choice, consequences | Markdown, adr-tools format, one file per decision | Review; immutable once Accepted | Exists (1–22) |
| [Domain model](architecture/domain-model.md) | Bounded contexts, aggregates, invariants | Markdown + Mermaid | Invariants become property and unit tests | Exists |
| C4 model, [`workspace.dsl`](workspace.dsl) | People, systems, containers, components, relations | Structurizr DSL | DSL validation; component tags checked against dependency rules | Exists |
| Dependency rules | Ring boundaries | dependency-cruiser config | CI fails the build | Pending (walking skeleton) |
| Ruleset specs, `games/<game>/ruleset-<version>.md` | One game's rules for one version, with numbered rule IDs | Markdown | Phase tests cite rule IDs | Pending; Werewolf v1 lives in `legacy/` until then |
| Event and request catalog | Every event type and its audience; every request schema | TypeScript unions + Zod in code; a table generated from them | Type checker, leak tests | Pending (walking skeleton) |
| Data schemas | Match DB, Memory DB, analytics star schema | SQL migrations + schema docs | Migrations | Pending |
| `research/`, `legacy/` | Inputs: research findings and the previous draft | Markdown | Never truth | Copied in by hand |

## When two artefacts disagree

- On **what is**, the executable artefact wins: the dependency rules, the event catalog in code, the migrations.
- On **what was intended**, the ADR or spec wins.
- Either way, the mismatch is a bug in one of them. Raise it rather than silently fixing either.

## How decisions get made

Design discussions happen with Carlos. A decision is recorded as an ADR, and structure changes go into `workspace.dsl`. Claude Code applies decisions recorded here; it doesn't make new ones (see the rules in `CLAUDE.md`).
