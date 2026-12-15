# 29. Social episodes may have their own renderer

Date: 2026-12-05

## Status

Accepted

Amends [ADR 24](0024-presentation.md).

## Context

ADR 24 gives the client one renderer, one camera and one composer, built on three's own `EffectComposer`. It also makes the [Director](../../glossary.md#director) the only clock.

The space where [social episodes](../../glossary.md#social-episode) play was approved before the client existed, built on a different stack:
- pmndrs `postprocessing`, with passes of its own: glitch, light streaks, lens, depth of field and a mirror floor;
- a slow, continuous shift between its architectural states.

It must look exactly as approved. Porting it onto the shared stage would change its glow and its passes.

## Decision

- **A [social module](../../glossary.md#social-module)'s presentation may bring its own stage:** its own renderer, camera rig and post stack, behind the same interface as the shared stage. The Director, [beats](../../glossary.md#beat), overlay and sound work the same on either.
- **An [episode](../../glossary.md#episode) plays on one stage, never both.** The client builds only the stage its episode needs.
- **pmndrs `postprocessing` is allowed in such a stage,** and nowhere else in the client. It is pinned to an exact version, like three.
- **Ambient motion that no [event](../../glossary.md#event) causes,** such as the space's shift between its states, runs on that stage's own clock. Everything an event causes still waits for the Director.
- *Amends ADR 24:* one renderer per episode, not one for the whole client; a second post-processing library; ambient motion on its own clock.

## Consequences

- The client carries two post-processing libraries.
- The stage that brings its own renderer is responsible for its own pixel budget and its own guard against bad pixels. The social episodes' space already has both.
- The whole bundle still runs on one three version. If that version changes, the social episodes' space is checked frame by frame against its approved look.
