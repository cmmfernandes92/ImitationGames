import type { EventEnvelope } from "@ig/core/domain";
import type { ModulePresentation } from "../modules/presentation.ts";
import type { AnyEffect } from "./beat.ts";
import type { Director } from "./director.ts";
import type { DirectorStage } from "./interfaces.ts";

/*
 * The timeline: a preview's own controls at the foot of the page, so that a moment can be looked at again and again
 * while it is being designed. TEMPORARY: a development tool, not part of a live client; it uses only the Director's
 * public interface, and removing it is deleting this file. One tick for every received event that makes beats,
 * grouped by chapter; a tick plays from there. The strip is written when the show moves on to another event, never
 * once a frame, as one opaque, square strip (DOM moving over the picture can take down Chrome's GPU process).
 */

/** A received event that makes beats, as the timeline names it. `index`: its place in the received log. */
export interface TimelineMark {
  readonly index: number;
  readonly title: string;
  readonly chapter: string;
}

/** A switch of the preview's own, on a key and on a button of the strip. `pressed`: whether it is on now. */
export interface TimelineButton {
  readonly key: string;
  readonly label: string;
  readonly title?: string;
  run(): void;
  pressed?(): boolean;
}

/** A name for an event on the timeline, given what was presented before it. Null: its type, in no chapter. */
export type Describe<S> = (envelope: EventEnvelope, state: S) => { readonly title: string; readonly chapter: string } | null;

/** The strip itself: ticks, a play button, the title of the event playing, and the preview's switches. */
export interface TimelineStrip {
  /** The event now playing, by received index (−1: none; the last one stays marked). */
  at(index: number): void;
  paused(on: boolean): void;
  /** Shows each switch as it is now. */
  refresh(): void;
  /** The mark `by` before (negative) or after the one now playing, as a received index. */
  step(by: number): number;
  dispose(): void;
}

/** Every received event that makes beats, folded from the start (the presentation is pure, so this shows nothing). */
export function timelineMarks<S>(
  presentation: Pick<ModulePresentation<S, AnyEffect>, "initialState" | "apply" | "present">,
  received: readonly EventEnvelope[],
  describe?: Describe<S>,
): TimelineMark[] {
  const out: TimelineMark[] = [];
  let s = presentation.initialState();
  received.forEach((envelope, index) => {
    if (presentation.present(envelope, s).length) out.push({ index, ...(describe?.(envelope, s) ?? { title: envelope.event.type, chapter: "" }) });
    s = presentation.apply(s, envelope);
  });
  return out;
}

/** The strip, in `parent`. `onSeek(index)`: a tick was clicked; `onPause()`: the play button was. */
export function createTimelineStrip({
  parent = document.body,
  marks,
  onSeek,
  onPause,
  buttons = [],
}: {
  readonly parent?: HTMLElement;
  readonly marks: readonly TimelineMark[];
  readonly onSeek: (index: number) => void;
  readonly onPause: () => void;
  readonly buttons?: readonly TimelineButton[];
}): TimelineStrip {
  const root = document.createElement("div");
  root.className = "timeline";
  const play = document.createElement("button");
  play.className = "timeline-play";
  play.addEventListener("click", () => onPause());
  const title = document.createElement("span");
  title.className = "timeline-title";
  const track = document.createElement("div");
  track.className = "timeline-track";
  const extra = document.createElement("div");
  extra.className = "timeline-buttons";
  root.append(play, track, title, extra);
  parent.appendChild(root);

  const ticks: (TimelineMark & { readonly el: HTMLButtonElement })[] = [];
  let group: HTMLDivElement | null = null, chapter: string | null = null;
  for (const m of marks) {
    if (m.chapter !== chapter || !group) {
      chapter = m.chapter;
      group = document.createElement("div");
      group.className = "timeline-chapter";
      const label = document.createElement("span");
      label.textContent = chapter;
      group.appendChild(label);
      track.appendChild(group);
    }
    const b = document.createElement("button");
    b.title = m.title;
    b.addEventListener("click", () => onSeek(m.index));
    group.appendChild(b);
    ticks.push({ ...m, el: b });
  }
  const made = buttons.map((spec) => {
    const b = document.createElement("button");
    const key = document.createElement("kbd");
    key.textContent = spec.key;
    b.append(key, spec.label);
    b.title = spec.title ?? "";
    b.addEventListener("click", () => {
      spec.run();
      refresh();
    });
    extra.appendChild(b);
    return { spec, el: b };
  });
  function refresh(): void {
    for (const { spec, el } of made) if (spec.pressed) el.setAttribute("aria-pressed", String(!!spec.pressed()));
  }
  refresh();

  let now = -1;
  return {
    at(index) {
      if (index >= 0) now = index;
      for (const t of ticks) {
        t.el.classList.toggle("now", t.index === now);
        t.el.classList.toggle("done", t.index < now);
      }
      const m = ticks.find((t) => t.index === now);
      title.textContent = m ? m.title : "";
    },
    paused(on) {
      play.textContent = on ? "play" : "pause";
      play.setAttribute("aria-pressed", String(on));
    },
    refresh,
    step(by) {
      const i = ticks.findIndex((t) => t.index === now);
      return ticks[Math.max(0, Math.min(ticks.length - 1, (i < 0 ? 0 : i) + by))]?.index ?? 0;
    },
    dispose() {
      root.remove();
    },
  };
}

/**
 * The received event being played, by index, or −1. Read from what the Director shows: between frames, an event is
 * in play exactly while the Director is started and not idle, and it is the first not yet presented.
 */
export function playing<S>(director: Director<S>): number {
  return director.started && !director.idle ? director.presented.length : -1;
}

/**
 * Plays on from received event `index`: everything before it counts as shown. Forward, the Director skips there;
 * back (or to the event in play again), it starts over from the received log and skips there. The place it ends in
 * is caught up by the module's `settle` (required on the shared stage), or else by the skipped effects of that place;
 * if that is another place than the one on screen, it is arranged and shown on the next updates (ADR 34).
 */
export function seekDirector<S>(director: Director<S>, index: number): void {
  const next = director.presented.length + (playing(director) >= 0 ? 1 : 0);
  if (index < next) {
    const received = director.received;
    director.reset();
    for (const envelope of received) director.receive(envelope);
  }
  director.skip(undefined, Math.max(0, Math.min(director.received.length, index)));
  director.start();
}

/** The timeline over a Director: the strip, seeking, pausing, and the strip kept on the event playing. */
export interface Timeline {
  /** Once a frame: marks the event playing on the strip when it changes. */
  update(): void;
  /** Plays on from received event `index`. */
  seek(index: number): void;
  /** Holds (true) or plays on (false); no argument: the other. Returns whether it holds now. */
  pause(on?: boolean): boolean;
  readonly paused: boolean;
  readonly strip: TimelineStrip;
  dispose(): void;
}

/**
 * The timeline for a Director that has received the events to look at (the marks are made once, from them). Pausing
 * sets the Director's speed to 0, and the stage's if given, and puts both back after; seeking eases the focus out.
 */
export function createTimeline<S>({
  director,
  presentation,
  describe,
  stage,
  parent,
  buttons,
}: {
  readonly director: Director<S>;
  readonly presentation: Pick<ModulePresentation<S, AnyEffect>, "initialState" | "apply" | "present">;
  readonly describe?: Describe<S>;
  readonly stage?: Pick<DirectorStage, "focus"> & { speed: number };
  readonly parent?: HTMLElement;
  readonly buttons?: readonly TimelineButton[];
}): Timeline {
  let held: { readonly director: number; readonly stage: number } | null = null;
  let shown = -1;
  const pause = (on = !held): boolean => {
    if (on && !held) {
      held = { director: director.speed, stage: stage?.speed ?? 1 };
      director.speed = 0;
      if (stage) stage.speed = 0;
    } else if (!on && held) {
      director.speed = held.director;
      if (stage) stage.speed = held.stage;
      held = null;
    }
    strip.paused(!!held);
    return !!held;
  };
  const seek = (index: number) => {
    seekDirector(director, index);
    stage?.focus?.(false);
    pause(false);
  };
  const strip = createTimelineStrip({ ...(parent && { parent }), marks: timelineMarks(presentation, director.received, describe), onSeek: seek, onPause: () => pause(), ...(buttons && { buttons }) });
  strip.paused(false);
  return {
    update() {
      const now = playing(director);
      if (now === shown) return;
      shown = now;
      strip.at(now);
    },
    seek,
    pause,
    get paused() {
      return !!held;
    },
    strip,
    dispose() {
      if (held) pause(false);
      strip.dispose();
    },
  };
}
