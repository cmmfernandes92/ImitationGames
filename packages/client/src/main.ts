/**
 * The Web Client's composition (ADR 24): the feed client hands received events to the Director,
 * which asks the episode's module for beats and plays them on the stage and the overlay.
 *
 *   ?viewer=spectator | seat:<id> | host    whose projection to watch (default: the spectator's); `host` also
 *                                           shows the host's page for a town hall (ADR 28), playing any missed lines
 *                                           in order with a Skip to now button while behind
 *   ?speed=4                                development only: play faster than watching pace
 *   ?mute                                   development only: no sound
 *   ?voice=off                              text even when the server has voices (started with --voices; a test)
 *   ?dpr=1                                  cap the pixel ratio (the stage holds itself to a 1080p budget anyway)
 *   ?from=4                                 a rewatch from day (round) 4: everything before it is set at once
 *   ?timeline                               development only: show the preview timeline strip (space pause, ← → step, R restart, F fast)
 *   ?baked=0 | check                        the asset store off, or checked against its recipes (ADR 31)
 *
 * Each episode plays on the stage its presentation asks for: the shared stage, or a social module's own (ADR 29).
 * Only that one is built, so only one WebGL context exists. The status line in the corner shows the frame time
 * and the pixel ratio the stage is drawing at.
 */
import type { CoreEvent, EpisodeId, Seat } from "@ig/core/domain";
import { storeOptions } from "./assets/page.ts";
import { assets } from "./assets/store.ts";
import { castSeats } from "./cast/cast.ts";
import { castVoices } from "./cast/voices.ts";
import type { AnyEffect, Line } from "./director/beat.ts";
import { createDirector, type Director, type DirectorScreen } from "./director/director.ts";
import { connectFeed } from "./feed/feed-client.ts";
import type { ModulePresentation, StageView } from "./modules/presentation.ts";
import { presentationFor } from "./modules/registry.ts";
import { createHostPage, isHostBehind, startHostPlayback, type HostPage } from "./overlay/host.ts";
import { bridgeOverlay, type OverlayBridge } from "./overlay/bridge.ts";
import { createOverlay } from "./overlay/overlay.ts";
import { mountTimeline, type MountedTimeline } from "./overlay/timeline-host.ts";
import type { ScreenStage, ScreenStageFactory } from "./stage/screen-stage.ts";
import { createSound } from "./sound/ambience.ts";
import { createVoices } from "./sound/voices.ts";
import { createStage } from "./stage/stage.ts";

const params = new URLSearchParams(location.search);
const viewer = params.get("viewer") ?? "spectator";
const isHost = viewer === "host";
const speed = Math.max(0.1, Number(params.get("speed")) || 1);
const muted = params.has("mute");
/** `?timeline`: mount the temporary preview timeline strip with keyboard controls. */
const showTimeline = params.has("timeline");
/** `?from=<day>`: start at that day's first phase, everything before it set at once (a rewatch; presentation only). */
const fromDay = Number(params.get("from")) || undefined;
/** Where the asked-for day begins in the received events, once it has arrived. */
let fromIndex: number | undefined;
const cap = Number(params.get("dpr"));
const stageOptions = cap > 0 ? { pixelRatio: cap } : {};
const container = document.getElementById("stage") as HTMLElement;
const overlay = createOverlay(document.getElementById("overlay") as HTMLElement);
const sound = createSound();
/** Voices instead of reading (a test): on when the server was started with --voices. Until it answers, lines are text. */
const voices = createVoices();
const voicesReady: Promise<void> =
  !muted && params.get("voice") !== "off"
    ? fetch("/api/voices")
        .then((response) => {
          voices.enabled = response.ok;
        })
        .catch(() => undefined)
    : Promise.resolve();

let stage: ScreenStage | undefined;
/** Which factory built the current stage, so an episode on the same kind of stage reuses it. */
let stageFactory: ScreenStageFactory | undefined;
let director: Director<unknown> | undefined;
let currentPresentation: ModulePresentation<unknown, AnyEffect> | undefined;
let bridge: OverlayBridge | undefined;
let timeline: MountedTimeline | undefined;
let skipHostToNow: (() => void) | undefined;
let connection = "connecting";
/** Set while the places are being built, before anything is shown. */
let preparing: string | null = null;
/** True while the active stage's WebGL context is gone. */
let contextLost = false;
/** Bumped by every new episode, so a preparation that finishes late knows it is no longer wanted. */
let episode = 0;
/** Episode prepared ahead of `episode_started` from a `staged` message, so the live start reuses it. */
let stagedEpisodeId: EpisodeId | undefined;
/** Matching `episode_started` already prepared via `staged`, so it feeds into the ready Director without re-preparing. */
let episodeStartedHandled: EpisodeId | undefined;
/** Events received since the episode began, counted for `?from=`. */
let receivedCount = 0;
/** The status line is redrawn this often, not every frame: changing text over the picture costs the compositor. */
const STATUS_EVERY = 0.5;
let sinceStatus = STATUS_EVERY;

function resetEpisodeState(): void {
  episode += 1;
  preparing = null;
  director = undefined;
  currentPresentation = undefined;
  bridge = undefined;
  skipHostToNow = undefined;
  timeline?.dispose();
  timeline = undefined;
  overlay.module(null);
  overlay.line(null);
  overlay.start(null);
  overlay.veil(true);
  host?.reset();
}

function updateStatus(): void {
  const frameText = contextLost
    ? "lost"
    : stage
      ? `${Math.round(stage.frameMs)} ms · ×${stage.pixelRatio.toFixed(2)} px`
      : "";
  const what = preparing ?? (director ? `${director.presented.length}/${director.received.length} events${director.speed !== 1 ? ` · speed ×${director.speed}` : ""}` : "waiting for an episode");
  overlay.status(`${connection} · ${what}${frameText ? ` · ${frameText}` : ""}`);
}

container.addEventListener("stage-context-lost", () => {
  contextLost = true;
  overlay.start(null);
  overlay.fault("The 3D view lost its graphics. Reload this page.");
  updateStatus();
});

const feed = connectFeed(
  viewer,
  (message) => {
    switch (message.type) {
      case "hello":
        receivedCount = 0;
        stagedEpisodeId = undefined;
        episodeStartedHandled = undefined;
        break;
      case "staged":
        stagedEpisodeId = message.episodeId;
        episodeStartedHandled = undefined;
        receivedCount = 0;
        fromIndex = undefined;
        resetEpisodeState();
        prepareEpisode(message.episodeId, message.moduleId, message.seats);
        break;
      case "episode":
        if (stagedEpisodeId === message.episodeId) {
          stagedEpisodeId = undefined;
          episodeStartedHandled = message.episodeId;
          break;
        }
        stagedEpisodeId = undefined;
        episodeStartedHandled = undefined;
        resetEpisodeState();
        break;
      case "event": {
        const event = message.envelope.event as { type: string; policy?: string; to?: string };
        if (event.type === "episode_started") {
          if (episodeStartedHandled === message.envelope.episodeId) {
            episodeStartedHandled = undefined;
          } else {
            const started = message.envelope.event as Extract<CoreEvent, { type: "episode_started" }>;
            receivedCount = 0;
            fromIndex = undefined;
            prepareEpisode(message.envelope.episodeId, started.moduleId, started.seats);
          }
        }
        if (fromDay && fromIndex === undefined && event.type === "phase_started" && (message.envelope.event as { round?: number }).round === fromDay) fromIndex = receivedCount;
        director?.receive(message.envelope);
        receivedCount += 1;
        // A new line is coming: TALK waits until it has been shown (received is not presented, ADR 24).
        host?.caughtUp(false);
        host?.behind(isHostBehind(director));
        // The shared floor events (ADR 12) say how the floor is given now.
        if (event.type === "floor_granted") host?.policy(event.policy ?? null);
        if (event.type === "floor_policy_changed") host?.policy(event.to ?? null);
        break;
      }
      case "caught_up":
        if (showTimeline && director?.started) rebuildTimeline();
        break;
      case "host_waiting":
        host?.waiting({ requestId: message.requestId, kind: message.kind, options: message.options });
        break;
      case "host_idle":
        host?.waiting(null);
        break;
      case "host_error":
        host?.error(message.message);
        break;
      case "error":
        if (message.message === "another host page took over") feed.close();
        overlay.line({ kind: "card", text: message.message });
        break;
    }
  },
  (status) => {
    connection = status;
  },
);

if (isHost) document.body.classList.add("host-viewer");
/** The host's page has its own layer: rendering into the overlay's would replace the subtitles. */
const host: HostPage | undefined = isHost
  ? createHostPage(
      document.body.appendChild(document.createElement("div")),
      (m) => feed.send(m),
      () => skipHostToNow?.(),
    )
  : undefined;
/** The host's history keeps every line the screen shows, besides the subtitle. */
const screen: DirectorScreen = host
  ? {
      line: (line: Line | null) => {
        // a voiced line goes into the history whole, once, with its first caption
        if (line && line.kind !== "card" && !line.caption) host.remember(line);
        if (line?.caption?.index === 0) host.remember({ ...line, text: line.caption.whole });
        overlay.line(line);
      },
      veil: (covered) => overlay.veil(covered),
    }
  : overlay;

function rebuildTimeline(): void {
  if (!showTimeline || !director || !currentPresentation || !stage) return;
  timeline?.dispose();
  timeline = mountTimeline({
    director,
    presentation: currentPresentation,
    stage,
    onSeek: () => bridge?.reset(),
  });
}

function frame(dt: number): void {
  director?.update(dt);
  bridge?.sync();
  timeline?.update();
  if (!muted && stage) {
    sound.play(stage.ambience);
    sound.duck(voices.position() !== undefined); // the ambience dips while a voice speaks
  }
  if ((sinceStatus += dt) < STATUS_EVERY) return;
  sinceStatus = 0;
  if (host && stage) {
    host.caughtUp(director?.idle === true);
    host.behind(isHostBehind(director));
    const anchors = stage.anchors?.();
    if (anchors) host.anchors(anchors);
  }
  updateStatus();
}

function readStageView(current: ScreenStage): StageView | null {
  const raw = current.view;
  if (!raw) return null;
  return current.place !== undefined ? { ...raw, place: current.place } : raw;
}

/** The stage this presentation plays on: built the first time it is needed, kept while the next episode wants the same. */
function stageFor(presentation: ModulePresentation<unknown>): ScreenStage {
  const factory: ScreenStageFactory = presentation.stage ?? createStage;
  if (stage && stageFactory === factory) return stage;
  stage?.dispose();
  contextLost = false;
  overlay.fault(null);
  stage = factory(container, stageOptions);
  stageFactory = factory;
  stage.onFrame(frame);
  return stage;
}

function prepareEpisode(episodeId: EpisodeId, moduleId: string, seats: readonly Seat[]): void {
  const presentation = presentationFor(moduleId);
  if (!presentation) {
    overlay.line({ kind: "card", text: `Nothing knows how to show "${moduleId}"` });
    overlay.veil(false);
    return;
  }
  const names = new Map(seats.map((s) => [s.seatId, s.displayName]));
  const nameOf = (seat: string) => names.get(seat) ?? seat;
  overlay.names(nameOf);
  host?.names(nameOf);
  host?.closeConfirm(presentation.hostCloseConfirm);
  const seated = castSeats(seats);
  const current = stageFor(presentation);
  current.cast(presentation.places, seated);
  voices.cast(castVoices(seats), episodeId);
  const typedPresentation = presentation as ModulePresentation<unknown, AnyEffect>;
  currentPresentation = typedPresentation;
  timeline?.dispose();
  timeline = undefined;
  let next: Director<unknown> | undefined;
  const activeBridge = presentation.overlay
    ? bridgeOverlay({
        presentation: typedPresentation,
        stage: current,
        overlay,
        getDirector: () => next,
      })
    : undefined;
  bridge = activeBridge;
  next = createDirector({
    presentation: typedPresentation,
    stage: activeBridge ? activeBridge.stage : current,
    screen,
    speed,
    voice: voices,
  });
  overlay.module(typedPresentation.overlay ?? null, {
    state: next.state,
    cast: seated,
    subtitle: typedPresentation.subtitle,
    view: () => readStageView(current),
  });
  current.speed = speed;
  director = next;
  const mine = ++episode;
  // every place is built and compiled first, behind the veil, so that no change of place stalls the picture
  preparing = "preparing places";
  // the asset store first: places ask it for what they are built from (ADR 31)
  void Promise.all([
    voicesReady,
    assets
      .load(moduleId, storeOptions(params))
      .then(() =>
        current.prepare((done, total) => {
          preparing = `preparing places ${done}/${total}`;
        }),
      )
      .catch((error: unknown) => console.warn("preparing places:", error)),
  ]).finally(() => {
      if (mine !== episode) return;
      preparing = null;
      assets.release();
      console.info("asset store", assets.report());
      if (presentation.overlay && current.portraits) {
        overlay.portraits(current.portraits(seated));
      }
      const go = () => {
        if (isHost) {
          const playback = startHostPlayback(next, (line) => host?.remember(line), () => {
            activeBridge?.sync();
            host?.caughtUp(next.idle);
            host?.behind(isHostBehind(next));
          });
          skipHostToNow = playback.skipToNow;
          if (!contextLost) feed.send({ type: "host_ready" });
        } else {
          next.start();
          if (fromIndex !== undefined) next.skip(undefined, fromIndex);
          activeBridge?.sync();
        }
        if (showTimeline) rebuildTimeline();
      };
      if (contextLost) return;
      // the opening plays behind the start button; the episode waits for it. Without an opening, voices still need the
      // button: its click is the only way the browser lets them sound
      if (presentation.opening || (voices.enabled && !muted)) {
        if (presentation.opening) {
          current.show(presentation.opening);
          overlay.veil(false);
        }
        overlay.start("START", () => {
          if (!muted) {
            sound.unlock(); // the click is the gesture the browser wants before it lets anything sound
            voices.unlock();
          }
          overlay.start(null);
          go();
        });
      } else go();
    });
}

overlay.status("connecting · waiting for an episode");
// development only: the stage and the Director, to read from the console (and `director.speed` to skip ahead)
Object.assign(window, {
  __assets: assets,
  __client: {
    get stage() {
      return stage;
    },
    get director() {
      return director;
    },
    voices,
  },
});
