# 20. C4 model in Structurizr DSL, rendered through Docker

Date: 2026-10-26

## Status

Accepted

## Context

Diagrams drawn separately per level drift apart. Mermaid renders on GitHub, but each view is drawn by hand, and its C4 support is experimental.

## Decision

- The C4 model (levels 1–3) lives in one Structurizr DSL file, `docs/workspace.dsl`. Every view is generated from that one model.
- The DSL also pulls in the ADRs and the architecture docs, so the [viewer](../../glossary.md#viewer) shows diagrams, decisions and docs together.
- It is rendered locally with the `structurizr/structurizr` Docker image (`local` command). Java is never installed on the Mac. The older Structurizr Lite and CLI images are retired and not used.
- Every view uses **auto-layout**. A view switches to manual layout only if auto-layout makes it unreadable; from then on `docs/workspace.json` is committed, because it holds that view's positions.
- Exports (Mermaid, PNG, SVG) are only for publishing, generated from the DSL and never edited by hand. Mermaid exports lose manual positions; PNG and SVG keep them.
- A VS Code extension for DSL highlighting is optional.

## Consequences

- One structural model; levels can't contradict each other.
- A validation script catches a broken DSL before commit.
