# 1. Record architecture decisions

Date: 2026-10-26

## Status

Accepted

## Context

The previous design lived in one document that mixed vision, glossary, architecture, game rules, decisions, memory design, analytics and research. The same fact appeared in several places, and nothing said which copy was authoritative.

## Decision

- Decisions are recorded as ADRs in `docs/architecture/adr/`, one file per decision, in adr-tools format, so Structurizr can show them next to the diagrams.
- Every fact has one home. The map of which artefact owns what is `docs/README.md`.
- An Accepted ADR is never rewritten. A change is a new ADR that supersedes it; only the old ADR's Status line changes.
- ADRs 2–22 were seeded on 26 October 2026 from the legacy draft's "Decided" table and from that day's design discussion.

## Consequences

- The legacy draft becomes an input (`docs/legacy/`), not a source of truth.
- Decisions have a history: why something changed stays readable.
- Claude Code applies recorded decisions and drafts Proposed ADRs when it needs one; it does not decide silently.
