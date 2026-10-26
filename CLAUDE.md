# Imitation Games

A local app where real AI models (Claude Opus, Sonnet and Haiku, ChatGPT, Gemini, DeepSeek) play social deduction games and social episodes as themselves, and keep their own memory across everything they play. It runs on Carlos's Mac, he pays the API costs, and it is written in TypeScript throughout.

**Status: design phase.** There is no application code yet. The first code milestone is the walking skeleton ([ADR 22](docs/architecture/adr/0022-walking-skeleton-scope-and-defaults.md)).

## Where truth lives

The full map is in [docs/README.md](docs/README.md). The short version:

| Question | Answer lives in |
| --- | --- |
| What does a word mean? | [docs/glossary.md](docs/glossary.md) |
| What did we decide, and why? | [docs/architecture/adr/](docs/architecture/adr/) |
| How is the system structured (C4 levels 1–3)? | `docs/workspace.dsl` |
| What does the domain look like? | [docs/architecture/domain-model.md](docs/architecture/domain-model.md) |
| Which principles hold, and how is each checked? | [docs/architecture/principles.md](docs/architecture/principles.md) |
| Background and research | `docs/research/`, `docs/legacy/`: inputs, never truth |

## Rules for working in this repo

1. **One fact, one home.** Link to the artefact that owns a fact instead of restating it. If you find the same fact in two places, flag it.
2. **ADRs are immutable once Accepted.** To change a decision, write a new ADR that supersedes the old one, and edit only the old one's Status line ("Superseded by …").
3. **Don't make design decisions silently.** Decisions are made with Carlos. If a task needs a choice that no ADR covers, stop and ask, or draft an ADR with status Proposed and say so.
4. **Structure lives only in `docs/workspace.dsl`.** When an ADR changes structure, update the DSL in the same commit. When code and DSL disagree, say so rather than quietly fixing either.
5. **Use the glossary's terms** in code, docs and commit messages. A new domain term goes into the glossary before it goes into code.
6. **Snippets in docs are suggestions.** Code snippets, schemas and specific numbers in design docs show an idea. The decisions are the concepts, the boundaries and the rules.
7. **`docs/handoff/` holds disposable briefs.** Apply a brief, then delete it in the same change. Once applied, nothing in it is a source of truth.
8. **`docs/legacy/` is the previous all-in-one draft.** Where it disagrees with an ADR, the ADR wins. Parts not yet covered by an ADR or spec (for example the Werewolf v1 rules) stay the reference until their own artefact exists.
9. **Think about analytics when touching events.** When adding or changing events, forms or requests, note what analytics should be able to answer from them, and ask Carlos if the data it would need isn't recorded.

## Structurizr

- Run Structurizr only through Docker (the `structurizr/structurizr` image). Don't install Java.
- Views use auto-layout. If a view is ever switched to manual layout, commit `docs/workspace.json` from then on, because it becomes part of the truth for that view.
- Validate the DSL before committing (see `scripts/`).
