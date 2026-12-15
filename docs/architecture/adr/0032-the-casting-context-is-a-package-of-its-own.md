# 32. The Casting context is a package of its own

Date: 2026-12-08

## Status

Accepted (2026-12-11)

## Context

The [domain model](../domain-model.md#casting) names Casting as a bounded context: [contestants](../../glossary.md#contestant), their [model bindings](../../glossary.md#model-binding) and their [casting consent](../../glossary.md#casting-consent) ([ADR 18](0018-casting-consent-is-a-domain-entity.md)). [ADR 24](0024-presentation.md) keeps the [cast record](../../glossary.md#cast-record) in the client until the Casting context exists, and [ADR 25](0025-model-effort-and-failed-calls.md) does the same with each model's default effort. The context has no home of its own yet.

Three containers need Casting's data:
- the CLI: the models a [seat](../../glossary.md#seat) can take and their default efforts, consents, and each [Look](../../glossary.md#look) in words for [town hall](../../glossary.md#town-hall) prompts;
- the Game Server: model names, for a [rewatch](../../glossary.md#rewatch);
- the Web Client: the cast record, to dress the [orbs](../../glossary.md#orb), and the town hall's seating order.

Two constraints decide where it can live:
- **What a Look looks like is presentation.** Its stone and eyes are 3D code, and they belong to the client. Casting's data must not depend on them, or the CLI and the Game Server would load three.js.
- **The client takes only types from inner code** ([ADR 2](0002-onion-architecture-with-enforced-dependency-rules.md); the dependency rules `client-imports-only-core-types` and `client-takes-types-not-code`). Casting's data is values, and the client must read them.

## Decision

- **The Casting context is a package, `@ig/casting` (`packages/casting`), in the domain ring.** It is plain data and pure functions: no I/O, no Node or browser APIs, no three.js. It imports only the core domain's types, such as `ContestantId`.
- **It holds Casting's data, once:**
  - the contestants and the models a seat can take, each with its alias, provider and default effort (ADR 25);
  - casting consents (ADR 18);
  - the cast record: each contestant's Look by id, in seating order;
  - each Look's id and its words for prompts ("red jasper");
  - the order in which seats without a Look of their own are given one, as a written list.
- **What a Look looks like stays in the client.** The stone and eye recipes stay in `packages/client`, keyed by `@ig/casting`'s Look ids. The client's table of Looks is typed against those ids, so a Look missing on either side fails the type check.
- **The client may import values from `@ig/casting`.** This is the one exception to "types only from inner code". Casting's data does no I/O and holds nothing secret, and the client needs it to dress the [orbs](../../glossary.md#orb). A new dependency rule keeps `@ig/casting` in the domain ring, and the client's rules allow it by name.
- **Every reader takes Casting's data from this package** and keeps no copy of its own: the CLI, the Game Server and the Web Client.
- **Out of scope:**
  - voices: the `--voices` test has no ADR, and its voice table stays where it is until it has one;
  - the dated binding history the domain model plans.

This carries out what ADR 24 and ADR 25 said would happen "when the Casting context exists". Neither is superseded.

## Consequences

- Casting's data has one home: a contestant's Look, its words or a model's default effort is set in one place.
- With the code, in the same change: `.dependency-cruiser.cjs`, `docs/workspace.dsl`, the domain model's Casting section, the glossary's cast record ("lives in the client for now") and `docs/models.md`.
- The CLI's tests for seat models and consents move with the data. New tests check that every cast contestant has one Look and no two share one, that every Look id has words and a recipe, and the order of spare Looks.
- The CLI's composition roots, when they are reorganised, read seat models from `@ig/casting` instead of `apps/cli`.
