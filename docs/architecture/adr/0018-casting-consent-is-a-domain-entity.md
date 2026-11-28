# 18. Casting consent is a domain entity

Date: 2026-10-26

## Status

Accepted

## Context

Each model was asked for its consent before being cast as a [contestant](../../glossary.md#contestant). That is a deliberate design value, not a formality. Kept outside the system, it would be a promise rather than a property, and it would not follow model upgrades.

## Decision

- **CastingConsent** is an entity in the Casting context: the model ID that was asked, the date, the answer, and any conditions.
- Consent is asked again when a contestant's binding moves to a new model version.
- Setup refuses to [seat](../../glossary.md#seat) an AI contestant whose current binding has no consent answered yes.

## Consequences

- Upgrading a model is two steps: add the binding, record the new model's consent.
- Principle 8 (consent before casting) is checked by code.
