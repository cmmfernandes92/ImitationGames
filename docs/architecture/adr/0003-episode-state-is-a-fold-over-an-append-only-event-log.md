# 3. Episode state is a fold over an append-only event log

Date: 2026-10-26

## Status

Accepted

## Context

The prototype resumed games through a fragile `_skipping` chain and kept state in mutable objects. Replays, resumes and tests each needed their own mechanism.

## Decision

- An [episode](../../glossary.md#episode)'s state is `events.reduce(apply, initialState)`. Nothing changes state except appending an [event](../../glossary.md#event).
- Randomness comes from a seeded RNG whose seed is stored with the episode.
- Independent [requests](../../glossary.md#request) (all [votes](../../games/werewolf/glossary.md#vote), a [wolf meeting](../../games/werewolf/glossary.md#wolf-meeting)'s picks) run in parallel; their events are emitted in [seat](../../glossary.md#seat) order, so an episode is reproducible from its recorded answers.

## Consequences

- Resume, [rewatch](../../glossary.md#rewatch), [re-run](../../glossary.md#re-run) and testing all become "load events, fold".
- Model answers aren't deterministic, so resuming a live episode means re-running recorded answers up to the last event, not asking models again.
- Open, from the legacy draft: pure replay vs periodic snapshots plus the log. Leaning: snapshots plus log. To be decided when resume is built.
