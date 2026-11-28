# 2. Onion architecture with enforced dependency rules

Date: 2026-10-26

## Status

Accepted

## Context

The AI Traitors prototype's engine imported the web server in 7 places and kept 2,000 lines in one class. Boundaries that are only documented erode.

## Decision

- Four rings, every dependency pointing inward: **domain** (pure types and rules, no I/O), **application** (use cases), **ports** (interfaces the application owns), **adapters** (providers, storage, transport, UI).
- A composition root per runnable container (`apps/server`, `apps/cli`) is the only code that knows concrete adapters.
- [Modules](../../glossary.md#module) plug into the inner rings through the `ModuleDefinition` contract (ADR 9). A module's own scene or [host](../../glossary.md#host) lines sit with the adapters.
- A dependency linter (dependency-cruiser) fails the build when a ring imports outward, or when the client imports server code.

## Consequences

- The dependency-cruiser config is the executable truth for ring boundaries. The C4 component diagrams tag each component with its ring and must agree with it.
- The package layout (npm workspaces) follows the rings; the legacy draft's layout is the starting point.
