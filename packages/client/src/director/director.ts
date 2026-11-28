import type { EventEnvelope } from "@ig/core/domain";
import type { ModulePresentation } from "../modules/presentation.ts";
import type { Beat, Effect, Line, Shot } from "./beat.ts";
import { readingSeconds } from "./reading.ts";

/** What the Director needs of the stage. The stage owns the renderer; the Director only tells it what to show. */
export interface DirectorStage {
  /** The id of the place being shown, if any. */
  readonly place: string | undefined;
  /** Shows a place, building it if this is its first use. */
  show(place: string): void;
  /** Moves the camera to a shot of the current place. Returns the seconds the move takes (0: no such shot). */
  frame(shot: Shot): number;
  /** Applies an effect to the current place. Returns the seconds it takes. */
  play(effect: Effect): number;
  /** Closes the picture in on the last shot's subject (true), or eases it back to normal (false). */
  focus?(on: boolean): void;
}

/** What the Director needs of the overlay. */
export interface DirectorScreen {
  line(line: Line | null): void;
  /** Covers (true) or uncovers the stage, for a change of place. */
  veil(covered: boolean): void;
}

type Step =
  | { readonly kind: "veil"; readonly covered: boolean }
  | { readonly kind: "show"; readonly place: string }
  | { readonly kind: "beat"; readonly beat: Beat }
  | { readonly kind: "commit"; readonly envelope: EventEnvelope };

/** A change of place is covered by a veil: this long to cover, this long to uncover. */
const VEIL_SECONDS = 0.5;
/** A beat that only moves the camera still gives the move time to land. */
const SETTLE_SECONDS = 0.3;
/** A beat with focus lasts at least this long after its camera move, so the focus is seen. */
const FOCUS_HOLD_SECONDS = 4;

export interface Director<S> {
  /** An event has arrived from the feed. It joins the received log; nothing is shown yet. */
  receive(envelope: EventEnvelope): void;
  /** Drops everything: a new episode is coming. */
  reset(): void;
  /** Begins playing the received events. Until then the Director holds. */
  start(): void;
  /** Advances the clock. Called once a frame by the stage's loop; the only source of time (ADR 24). */
  update(dt: number): void;
  readonly started: boolean;
  /** How fast the clock runs: 1 is watching pace. Anything else is for development. */
  speed: number;
  /** Everything the screen has already played. The screen reads this, never the received log. */
  readonly presented: readonly EventEnvelope[];
  readonly received: readonly EventEnvelope[];
  readonly state: S;
  /** True when every received event has been presented. */
  readonly idle: boolean;
}

/**
 * The Director (glossary): the client's only clock. It takes received events in order, asks the
 * module's presenter for each one's beats, and plays them one at a time at watching pace.
 * `speed` scales time, for development: 1 is watching pace.
 */
export function createDirector<S>(options: {
  readonly presentation: ModulePresentation<S>;
  readonly stage: DirectorStage;
  readonly screen: DirectorScreen;
  readonly speed?: number;
}): Director<S> {
  const { presentation, stage, screen } = options;
  let speed = options.speed ?? 1;
  let received: EventEnvelope[] = [];
  let presented: EventEnvelope[] = [];
  let state = presentation.initialState();
  let next = 0; // index into received of the next event to present
  let steps: Step[] = [];
  let remaining = 0; // seconds left of the step being played
  let started = false;
  let lineUp = false;

  /** Turns the next received event into steps: its beats, each behind a veil if the place changes, then the commit. */
  function plan(envelope: EventEnvelope): Step[] {
    const out: Step[] = [];
    let place = stage.place;
    for (const beat of presentation.present(envelope, state)) {
      if (beat.place !== undefined && beat.place !== place) {
        if (place !== undefined) out.push({ kind: "veil", covered: true });
        out.push({ kind: "show", place: beat.place }, { kind: "veil", covered: false });
        place = beat.place;
      }
      out.push({ kind: "beat", beat });
    }
    out.push({ kind: "commit", envelope });
    return out;
  }

  /** Starts a step and returns how long it lasts. */
  function begin(step: Step): number {
    switch (step.kind) {
      case "veil":
        if (step.covered && lineUp) clearLine();
        screen.veil(step.covered);
        return VEIL_SECONDS;
      case "show":
        stage.show(step.place);
        return 0;
      case "beat": {
        const { beat } = step;
        let seconds = beat.seconds ?? 0;
        // effects first: a shot of a seat needs the place to know that seat is there
        for (const effect of beat.effects ?? []) seconds = Math.max(seconds, stage.play(effect));
        // a beat that doesn't ask for focus lets the picture ease back to normal
        stage.focus?.(beat.focus === true);
        if (beat.shot) {
          const move = stage.frame(beat.shot);
          seconds = Math.max(seconds, Math.min(move, 1.2) * 0.6 + (beat.line ? 0 : SETTLE_SECONDS));
          // focus starts once the camera has arrived: give it time to be seen
          if (beat.focus) seconds = Math.max(seconds, move + FOCUS_HOLD_SECONDS);
        }
        if (beat.line) {
          screen.line(beat.line);
          lineUp = true;
          seconds = Math.max(seconds, readingSeconds(beat.line));
        } else if (lineUp) clearLine();
        return seconds;
      }
      case "commit":
        state = presentation.apply(state, step.envelope);
        presented = [...presented, step.envelope];
        return 0;
    }
  }

  function clearLine(): void {
    screen.line(null);
    lineUp = false;
  }

  return {
    receive(envelope) {
      received = [...received, envelope];
    },
    reset() {
      received = [];
      presented = [];
      state = presentation.initialState();
      next = 0;
      steps = [];
      remaining = 0;
      started = false;
      clearLine();
    },
    start() {
      started = true;
    },
    update(dt) {
      if (!started) return;
      let budget = dt * speed;
      // a frame may finish several instant steps, but never loops for ever on an empty log
      for (let guard = 0; guard < 500; guard++) {
        if (remaining > 0) {
          const used = Math.min(remaining, budget);
          remaining -= used;
          budget -= used;
          if (remaining > 0) return;
        }
        let step = steps.shift();
        if (!step) {
          const envelope = received[next];
          if (!envelope) {
            if (lineUp) clearLine();
            return;
          }
          next += 1;
          steps = plan(envelope);
          step = steps.shift();
          if (!step) continue;
        }
        remaining = begin(step);
      }
    },
    get started() {
      return started;
    },
    get speed() {
      return speed;
    },
    set speed(next) {
      speed = Math.max(0, next);
    },
    get presented() {
      return presented;
    },
    get received() {
      return received;
    },
    get state() {
      return state;
    },
    get idle() {
      return next >= received.length && steps.length === 0 && remaining <= 0;
    },
  };
}
