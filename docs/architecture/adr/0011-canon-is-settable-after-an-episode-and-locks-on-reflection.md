# 11. Canon is settable after an episode and locks on reflection

Date: 2026-10-26

## Status

Accepted

## Context

Whether an [episode](../../glossary.md#episode) counts for memory ([canon](../../glossary.md#canon)) was set at creation in the legacy draft. A canon [match](../../glossary.md#match) can still go wrong (a bug, a broken prompt), and should then be discardable. But once a model has reflected on an episode, its memory can't be un-written.

## Decision

- Every episode has a canon flag. It can be set or changed after the episode ends.
- The flag **locks** as soon as any [reflection](../../glossary.md#reflection) session reads the episode or an episode linked to it.
- A linked [social episode](../../glossary.md#social-episode) has no canon flag of its own: it follows the match it is linked to. A standalone social episode (a hangout) sets its own.
- Non-canon episodes still load [pinned memory](../../glossary.md#pinned-memory), are stored and flagged in the [archive](../../glossary.md#archive), are invisible to memory tools, never trigger reflection, and remain in analytics (filterable).

## Consequences

- Bugged matches can be discarded before reflection without deleting anything.
- Reflection is the commit point for memory, which matches the current manual reflection workflow.
