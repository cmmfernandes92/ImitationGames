# 24. Presentation: the stack, the Director, and where a game's scenes live

Date: 2026-11-16

## Status

Accepted

Amended by [ADR 29](0029-social-episodes-may-have-their-own-renderer.md) and [ADR 34](0034-no-place-is-shown-until-it-is-whole.md)

This ADR takes three.js into scope.

## Context

The reference scenes (`references/`, not in git) are look-dev pages in plain JavaScript: each builds its own renderer, loads three.js from a CDN and mixes page code into scene code. The Web Client (ADR 19) needs one stack those looks can be ported to without rewriting their shaders. The domain model names a Presentation context and principle 5 puts pacing in the client, but nothing said what turns an [episode](../../glossary.md#episode)'s [events](../../glossary.md#event) into what the screen shows, and the engine runs ahead of the screen: a scripted [match](../../glossary.md#match) ends in milliseconds, and a stored one arrives all at once. ADR 2 puts "a [module](../../glossary.md#module)'s own scene" with the adapters but doesn't say where, and the dependency rules let the client import only types from the core, so a Werewolf scene could not see a Werewolf event.

## Decision

### The stack

- **TypeScript, strict, throughout the client,** scenes included. Shaders stay GLSL in template strings.
- **three.js on WebGL2, pinned to an exact version (0.184.0),** with `@types/three` pinned to its matching release (0.184.1). The approved shaders patch three's own shader chunks, so three is upgraded on purpose, never by a version range.
- **Not WebGPU, not React Three Fiber.** The shader patching doesn't exist on WebGPU, and the scenes are imperative.
- **camera-controls** for the camera rig, and **three's own `EffectComposer`** for post-processing.
- **An HTML overlay in Preact with signals** for everything that is not 3D: subtitles, cards, controls.
- **Vite** builds the client into `dist/`, which the Game Server serves (ADR 19). Look-dev pages are extra Vite pages that use the ported kit.
- **Dependencies are npm packages, bundled.** The client runs offline; nothing loads from a CDN.

### The Director, beats and places

- **The screen shows only what its [viewer](../../glossary.md#viewer)'s [projection](../../glossary.md#projection) contains** (ADR 5): spectating, everything the spectator may see; playing, the [seat](../../glossary.md#seat)'s view.
- **There is no cue channel for now.** While a model thinks, its [orb](../../glossary.md#orb) idles.
- **[Bids](../../glossary.md#bid) are never shown on screen,** even to the spectator.
- **No [Director](../../glossary.md#director) controls for now** (no pause, skip or speed).
- **The [contestants](../../glossary.md#contestant) are orbs, the same in every module.** A module supplies its own places and [moments](../../glossary.md#moment); it changes an orb only through the orb's own interface (eyes, states), never by replacing it.
- **Every place is loaded before the episode starts,** shaders compiled and textures uploaded before the start button appears, so no change of place stalls the picture.
- **Received is not presented.** The feed client keeps the [received log](../../glossary.md#received-log--presented-log); the screen reads only the presented log, the events the Director has already played. Nothing on screen may read ahead.
- **The Director is the only clock.** It plays one [beat](../../glossary.md#beat) at a time; a beat ends when its blocking parts end. Scene code never uses timers of its own.
- **A module's [presenter](../../glossary.md#presenter) turns its events into beats.** It is a pure function from the event (and the presented state) to a list of beats, testable without a renderer, and its `switch` over the module's events is exhaustive.
- **A beat names a place** and what happens there: a shot, a line (shown as a subtitle) and effects on the place.
- **A place owns its scene graph and nothing else.** The renderer, camera, post-processing and time belong to the stage. A place can be *set* to a state at once (for a seek, a reconnect or a [rewatch](../../glossary.md#rewatch) start) and can *play* a change. One renderer, one camera, one composer; places are built once and switched.
- **The stage holds itself to a pixel budget:** about a 1080p frame's worth of pixels whatever the window, a pixel ratio of at most 1.5, and a lower resolution (to 60% at the least) while frames run longer than about 34 ms.
- **A place describes its finish; the stage applies it** (exposure, bloom, grade, glow in the air, shafts of light), and a place may change it as it goes.
- **A place may carry the camera through a move of its own,** as an opening does; everywhere else the camera goes where a beat's shot sends it.
- **A place may name its [ambience](../../glossary.md#ambience),** a loop that fades into the next place's. Sound starts with the viewer's first click.
- **Reading time stands in for voice:** a line lasts as long as its text takes to read, with a [floor](../../glossary.md#floor) and a [cap](../../glossary.md#cap).
- **Presentation adds nothing to the [event log](../../glossary.md#event-log).** Anything the screen invents is marked as presentation only and never stored.
- **A temporary rewatch:** until rewatch is designed, the Game Server can be started on one stored episode and feed it through the spectator projection as it would a live one. Removed or replaced when rewatch is designed.

### Where a game's presentation lives

- **A module's scenes, presenter and assets live in the client,** in `packages/client/src/modules/<module>/`. three.js stays out of module packages and out of the server. The txt-log wording (`presentation/describe.ts`) stays in the module, because the server and the CLI use it.
- **The module publishes a contract:** one types-only entry (`@ig/<module>/contract`) that re-exports exactly what presentation may see. The client may import types from it and from nothing else in the module.
- **Shared client code never imports a module's folder,** except the one registry that maps a `moduleId` to its presentation, and **it knows no game** (principle 1 extended; the same vocabulary scan covers it).
- **Reusable places and props go into the shared kit; a game's own moments stay in its module folder.**
- **Werewolf's contract** re-exports `WerewolfEvent`, `VoteTarget`, `SpeechIntent`, `RoleId`, `Team`, `PhaseId`, `WerewolfOutcome` and `RequestKind`.
- **The dependency rules** let only `packages/client/src/modules/<m>/` and the registry import, type-only, from `packages/modules/*/src/contract.ts`.
- **The [cast record](../../glossary.md#cast-record)** (which [Look](../../glossary.md#look) each contestant's orb has) lives in the client for now, keyed by `contestantId`, and moves to the Casting context when it exists. A contestant without a Look, or seated more than once in one episode, gets a Look by seat.

Not built yet: the audio layer beyond one ambience loop per place, voices, holds for a viewer with nothing to see, the human seat's [request](../../glossary.md#request) gating, the switch to the spectator view when the human dies, the public "floor to X" event, and event schema versioning.

## Consequences

- The client gains runtime dependencies; nothing else depends on three.js. Ported scene code has to pass the strict compiler, so the port is more than a rename.
- The client has a testable core with no WebGL in it: the presenter, the presented state and the Director's queue. A leak cannot come from the client, which holds only what its projection sent.
- Every new event type forces a decision about how it is shown. Adding a game's presentation touches one folder in the client and one line in the registry.
- The client keeps a small fold of what has been presented, repeating a little of the module's state logic on purpose. If the wire format and the domain ever diverge, a mapper goes in at the feed boundary.
- With no cues, a live match with real models has dead air while they think; rewatch has none.
- Still to do: baking each stone to textures, a 30 fps cap, compiling shaders before cuts. The stream target is 1080p30 on the 2019 MacBook Pro.
