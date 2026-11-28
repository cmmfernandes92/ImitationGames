/**
 * The Web Client's composition (ADR 24): the feed client hands received events to the Director,
 * which asks the episode's module for beats and plays them on the stage and the overlay.
 *
 *   ?viewer=spectator | seat:<id>    whose projection to watch (default: the spectator's)
 *   ?speed=4                         development only: play faster than watching pace
 *   ?mute                            development only: no sound
 *   ?dpr=1                           cap the pixel ratio (the stage holds itself to a 1080p budget anyway)
 *
 * The status line in the corner shows the frame time and the pixel ratio the stage is drawing at.
 */
import type { CoreEvent, EventEnvelope } from "@ig/core/domain";
import { castSeats } from "./cast/cast.ts";
import { createDirector, type Director } from "./director/director.ts";
import { connectFeed } from "./feed/feed-client.ts";
import { presentationFor } from "./modules/registry.ts";
import { createOverlay } from "./overlay/overlay.ts";
import { createSound } from "./sound/ambience.ts";
import { createStage } from "./stage/stage.ts";

const params = new URLSearchParams(location.search);
const viewer = params.get("viewer") ?? "spectator";
const speed = Math.max(0.1, Number(params.get("speed")) || 1);
const muted = params.has("mute");

const cap = Number(params.get("dpr"));
const stage = createStage(document.getElementById("stage") as HTMLElement, cap > 0 ? { pixelRatio: cap } : {});
const overlay = createOverlay(document.getElementById("overlay") as HTMLElement);
const sound = createSound();
let director: Director<unknown> | undefined;
let connection = "connecting";
/** Set while the places are being built, before anything is shown. */
let preparing: string | null = null;
/** Bumped by every new episode, so a preparation that finishes late knows it is no longer wanted. */
let episode = 0;

/** The status line is redrawn this often, not every frame: changing text over the picture costs the compositor. */
const STATUS_EVERY = 0.5;
let sinceStatus = STATUS_EVERY;

stage.onFrame((dt) => {
  director?.update(dt);
  if (!muted) sound.play(stage.ambience);
  if ((sinceStatus += dt) < STATUS_EVERY) return;
  sinceStatus = 0;
  const frame = `${Math.round(stage.frameMs)} ms · ×${stage.pixelRatio.toFixed(2)} px`;
  const what = preparing ?? (director ? `${director.presented.length}/${director.received.length} events${director.speed !== 1 ? ` · speed ×${director.speed}` : ""}` : "waiting for an episode");
  overlay.status(`${connection} · ${what} · ${frame}`);
});

function begin(envelope: EventEnvelope): void {
  const started = envelope.event as Extract<CoreEvent, { type: "episode_started" }>;
  const presentation = presentationFor(started.moduleId);
  if (!presentation) {
    overlay.line({ kind: "card", text: `Nothing knows how to show "${started.moduleId}"` });
    overlay.veil(false);
    return;
  }
  const names = new Map(started.seats.map((s) => [s.seatId, s.displayName]));
  overlay.names((seat) => names.get(seat) ?? seat);
  stage.cast(presentation.places, castSeats(started.seats));
  const next = createDirector({ presentation, stage, screen: overlay, speed });
  director = next;
  const mine = ++episode;
  // every place is built and compiled first, behind the veil, so that no change of place stalls the picture
  preparing = "preparing places";
  void stage
    .prepare((done, total) => {
      preparing = `preparing places ${done}/${total}`;
    })
    .catch((error: unknown) => console.warn("preparing places:", error))
    .finally(() => {
      if (mine !== episode) return;
      preparing = null;
      // the opening plays behind the start button; the episode waits for it
      if (presentation.opening) {
        stage.show(presentation.opening);
        overlay.veil(false);
        overlay.start("START", () => {
          if (!muted) sound.unlock(); // the click is the gesture the browser wants before it lets anything sound
          overlay.start(null);
          next.start();
        });
      } else next.start();
    });
}

// development only: the stage and the Director, to read from the console (and `director.speed` to skip ahead)
Object.assign(window, { __client: { stage, get director() { return director; } } });

connectFeed(
  viewer,
  (message) => {
    switch (message.type) {
      case "hello":
        break;
      case "episode":
        episode += 1;
        preparing = null;
        director = undefined;
        overlay.line(null);
        overlay.start(null);
        overlay.veil(true);
        break;
      case "event":
        if (message.envelope.event.type === "episode_started") begin(message.envelope);
        director?.receive(message.envelope);
        break;
      case "error":
        overlay.line({ kind: "card", text: message.message });
        break;
    }
  },
  (status) => {
    connection = status;
  },
);
