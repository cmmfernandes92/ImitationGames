import type { EventEnvelope } from "@ig/core/domain";
import type { ModulePresentation } from "../modules/presentation.ts";
import type { AnyEffect, Beat, Line } from "./beat.ts";
import type { Caption, DirectorScreen, DirectorStage, DirectorVoice } from "./interfaces.ts";

export type { DirectorScreen, DirectorStage, DirectorVoice } from "./interfaces.ts";
import { readingSeconds } from "./reading.ts";

type Step =
  | { readonly kind: "arrange"; readonly place: string; readonly effects: readonly AnyEffect[] }
  | { readonly kind: "veil"; readonly covered: boolean }
  | { readonly kind: "show"; readonly place: string }
  | { readonly kind: "beat"; readonly beat: Beat<AnyEffect> }
  | { readonly kind: "commit"; readonly envelope: EventEnvelope };

/** A change of place is covered by a veil: this long to cover, this long to uncover. */
const VEIL_SECONDS = 0.5;
/** A voiced line waits at most this long for its clip; then it is shown as text, so the screen never stalls on a voice. */
const VOICE_WAIT_SECONDS = 3;
/** A voiced line holds this long after its speech ends, before the next beat. */
const VOICE_TAIL_SECONDS = 0.5;
/** Voiced lines asked for ahead of the one playing: enough to hide the making of a clip, few enough not to pay for lines nobody stays to hear. */
const VOICE_LOOKAHEAD = 6;

export interface Director<S> {
  /** An event has arrived from the feed. It joins the received log; nothing is shown yet. */
  receive(envelope: EventEnvelope): void;
  /** Drops everything: a new episode is coming. */
  reset(): void;
  /** Begins playing the received events. Until then the Director holds. */
  start(): void;
  /**
   * Presents everything received so far (or up to `until`) at once, with nothing animated (ADR 24's instant set): a
   * host's page that connects or reconnects catches up before watching live (ADR 28). Only the place it ends in counts
   * (ADR 34): if that is the place on screen, it is set at once; otherwise it is arranged out of sight and shown on the
   * next updates, and the places passed on the way are never shown. Either way the place takes the module's `settle`
   * for the state reached, or the skipped effects of that place if the module has none. No line is shown.
   */
  skip(onLine?: (line: Line) => void, until?: number): void;
  /** Advances the clock. Called once a frame by the stage's loop; the only source of time (ADR 24). */
  update(dt: number): void;
  readonly started: boolean;
  /** How fast the clock runs: 1 is watching pace. Anything else is for development, and has no voices. */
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
 *
 * No place is shown until it is whole (ADR 34). Before each change of place, cut or veiled, the stage arranges the next
 * place out of sight with the module's `settle` and the first beat's `present` and `title` effects, and the Director
 * holds, the last picture still on screen, until the stage says it is arranged. No time passes on its clock meanwhile.
 *
 * With voices, a line is heard instead of read (a test, 6 Dec). The Director asks for each line's clip as soon as it
 * knows the line, a few lines ahead of the one playing. A voiced beat starts at once (its camera and effects) and its
 * line starts when the clip is ready, or as text if the clip takes longer than a few seconds or can't be made. The
 * line lasts as long as the speech, and its captions follow the audio's own clock.
 */
export function createDirector<S>(options: {
  readonly presentation: ModulePresentation<S, AnyEffect>;
  readonly stage: DirectorStage;
  readonly screen: DirectorScreen;
  readonly speed?: number;
  readonly voice?: DirectorVoice;
}): Director<S> {
  const { presentation, stage, screen, voice } = options;
  let speed = options.speed ?? 1;
  let received: EventEnvelope[] = [];
  let presented: EventEnvelope[] = [];
  let state = presentation.initialState();
  let next = 0; // index into received of the next event to present
  let steps: Step[] = [];
  let remaining = 0; // seconds left of the step being played
  let started = false;
  let lineUp = false;
  /** True while waiting for the stage to finish arranging the next place out of sight. */
  let arranging = false;
  /** A place left by `skip()` to arrange and show on the next updates, until `show` runs. */
  let unshown: { readonly place: string; readonly effects: readonly AnyEffect[] } | null = null;

  /** A voiced line whose clip isn't ready yet, and how long it has waited. */
  let pending: { readonly line: Line; waited: number } | null = null;
  /** The voiced line being heard: its captions, and the next one to put up. */
  let heard: { readonly line: Line; readonly captions: readonly Caption[]; next: number } | null = null;
  // Looking ahead for voices: the next event whose lines aren't known yet, the presented state folded up to it,
  // and how many voiced lines each event looked at has.
  let lookNext = 0;
  let lookState = presentation.initialState();
  let voicedIn: number[] = [];

  const voiced = (line: Line | undefined): line is Line => line !== undefined && voice !== undefined && speed === 1 && voice.voices(line);

  /** Learns the lines of the event at `lookNext`, asking for the voiced ones' clips. */
  function look(): number {
    const envelope = received[lookNext]!;
    let count = 0;
    for (const beat of presentation.present(envelope, lookState)) {
      if (voiced(beat.line)) {
        voice!.prepare(beat.line);
        count += 1;
      }
    }
    lookState = presentation.apply(lookState, envelope);
    voicedIn[lookNext] = count;
    lookNext += 1;
    return count;
  }

  /** Keeps a few voiced lines asked for ahead of the one playing: as they arrive, in a live match. */
  function lookAhead(): void {
    if (!voice || speed !== 1) return;
    let ahead = steps.filter((s) => s.kind === "beat" && voiced(s.beat.line)).length;
    for (let i = next; i < lookNext; i++) ahead += voicedIn[i] ?? 0;
    while (ahead < VOICE_LOOKAHEAD && lookNext < received.length) ahead += look();
  }

  /** Effects on a place's opening beat that only say who is there, safe to apply before it is shown. */
  function entryEffects(beat: Beat<AnyEffect>): AnyEffect[] {
    return (beat.effects ?? []).filter((e) => e.type === "present" || e.type === "title");
  }

  /**
   * Turns the next received event into steps: its beats, each arranged out of sight and behind a veil if the place
   * changes (unless the beat cuts), then the commit (ADR 34).
   */
  function plan(envelope: EventEnvelope): Step[] {
    // the look-ahead fold must have passed this event, so it stays in step with what is presented
    while (voice && lookNext <= next - 1 && lookNext < received.length) look();
    const out: Step[] = [];
    let place = stage.place;
    for (const beat of presentation.present(envelope, state)) {
      if (beat.place !== undefined && beat.place !== place) {
        const effects: AnyEffect[] = [
          ...(presentation.settle ? presentation.settle(state, beat.place) : []),
          ...entryEffects(beat),
        ];
        out.push({ kind: "arrange", place: beat.place, effects });
        const veiled = !beat.cut;
        if (veiled && place !== undefined) out.push({ kind: "veil", covered: true });
        out.push({ kind: "show", place: beat.place });
        if (veiled) out.push({ kind: "veil", covered: false });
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
      case "arrange":
        stage.arrange(step.place, step.effects);
        arranging = true;
        return 0;
      case "veil":
        if (step.covered && lineUp) clearLine();
        screen.veil(step.covered);
        return VEIL_SECONDS;
      case "show":
        unshown = null;
        stage.show(step.place);
        return 0;
      case "beat": {
        const { beat } = step;
        let seconds = beat.seconds ?? 0;
        // effects first: a shot of a seat needs the place to know that seat is there
        for (const effect of beat.effects ?? []) seconds = Math.max(seconds, stage.play(effect));
        // a beat that doesn't ask for focus lets the picture ease back to normal
        stage.focus?.(beat.focus ?? false);
        if (beat.shot) {
          // a moving shot may fill the beat's least length: its own seconds, its effects, or its line's reading time
          const least = Math.max(seconds, beat.line ? readingSeconds(beat.line) : 0);
          const move = stage.frame(beat.shot, { seconds: least });
          const { settle, moveShare, moveCap, focusHold } = presentation.pacing;
          seconds = Math.max(seconds, Math.min(move, moveCap) * moveShare + (beat.line ? 0 : settle));
          // focus starts once the camera has arrived: give it time to be seen
          if (beat.focus) seconds = Math.max(seconds, move + focusHold);
        }
        if (voiced(beat.line)) {
          // the subtitle goes up with the voice; until then the last line comes down
          if (lineUp) clearLine();
          const status = voice!.status(beat.line);
          if (status === "waiting") pending = { line: beat.line, waited: 0 };
          else seconds = Math.max(seconds, status === "ready" ? say(beat.line) : show(beat.line));
        } else if (beat.line) seconds = Math.max(seconds, show(beat.line));
        else if (lineUp) clearLine();
        return seconds;
      }
      case "commit":
        commit(step.envelope);
        return 0;
    }
  }

  /** Shows a line as text: it lasts its reading time. */
  function show(line: Line): number {
    screen.line(line);
    lineUp = true;
    return readingSeconds(line);
  }

  /** Plays a line's clip and puts up its first caption: it lasts as long as the speech, and a little after. */
  function say(line: Line): number {
    const clip = voice!.play(line);
    const captions = clip.captions.length ? clip.captions : [{ at: 0, text: line.text }];
    heard = { line, captions, next: 1 };
    caption(0);
    return clip.seconds + VOICE_TAIL_SECONDS;
  }

  /** Puts up the latest caption the voice has reached. */
  function follow(): void {
    if (!heard) return;
    const at = voice?.position() ?? 0;
    let reached = -1;
    while (heard.next < heard.captions.length && heard.captions[heard.next]!.at <= at) reached = heard.next++;
    if (reached >= 0) caption(reached);
  }

  function caption(index: number): void {
    if (!heard) return;
    screen.line({ ...heard.line, text: heard.captions[index]!.text, caption: { index, whole: heard.line.text } });
    lineUp = true;
  }

  function commit(envelope: EventEnvelope): void {
    state = presentation.apply(state, envelope);
    presented = [...presented, envelope];
  }

  function clearLine(): void {
    screen.line(null);
    lineUp = false;
    heard = null;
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
      arranging = false;
      unshown = null;
      pending = null;
      lookNext = 0;
      lookState = presentation.initialState();
      voicedIn = [];
      voice?.stop();
      clearLine();
    },
    start() {
      started = true;
    },
    skip(onLine, until = received.length) {
      voice?.stop();
      pending = null;
      arranging = false;
      const effectsByPlace = new Map<string, AnyEffect[]>();
      const addEffects = (p: string | undefined, list: readonly AnyEffect[] | undefined) => {
        if (p === undefined || !list?.length) return;
        let bucket = effectsByPlace.get(p);
        if (!bucket) {
          bucket = [];
          effectsByPlace.set(p, bucket);
        }
        bucket.push(...list);
      };
      let place = stage.place;
      if (unshown) {
        place = unshown.place;
        if (!presentation.settle) addEffects(unshown.place, unshown.effects);
        unshown = null;
      }
      // whatever was playing is cut short: the rest of its beats are folded, not played, and its commit still happens
      for (const step of steps) {
        if (step.kind === "show") place = step.place;
        if (step.kind === "beat") {
          addEffects(place, step.beat.effects);
          if (step.beat.line) onLine?.(step.beat.line);
        }
        if (step.kind === "commit") commit(step.envelope);
      }
      steps = [];
      remaining = 0;
      for (; next < Math.min(until, received.length); next++) {
        const envelope = received[next]!;
        for (const beat of presentation.present(envelope, state)) {
          if (beat.place !== undefined) place = beat.place;
          addEffects(place, beat.effects);
          if (beat.line) onLine?.(beat.line);
        }
        commit(envelope);
      }
      // everything up to `next` is presented now: looking ahead carries on from there
      if (lookNext < next) {
        lookNext = next;
        lookState = state;
      }
      clearLine();
      if (place === stage.place) {
        // same place as on screen: put it in state at once, as before
        if (place !== undefined) {
          if (presentation.settle) stage.set(presentation.settle(state, place));
          else {
            const skipped = effectsByPlace.get(place);
            if (skipped?.length) stage.set(skipped);
          }
        }
        screen.veil(false);
      } else if (place !== undefined) {
        // another place: arrange, wait, show and lift the veil on the next updates
        const effects: readonly AnyEffect[] = presentation.settle
          ? presentation.settle(state, place)
          : (effectsByPlace.get(place) ?? []);
        unshown = { place, effects };
        steps = [
          { kind: "arrange", place, effects },
          { kind: "show", place },
          { kind: "veil", covered: false },
        ];
      } else {
        screen.veil(false);
      }
    },
    update(dt) {
      if (!started) return;
      let budget = dt * speed;
      lookAhead();
      follow();
      // a frame may finish several instant steps, but never loops for ever on an empty log
      for (let guard = 0; guard < 500; guard++) {
        if (arranging) {
          if (!stage.arranged) return;
          arranging = false;
        }
        if (pending) {
          const status = speed === 1 ? voice!.status(pending.line) : "none";
          if (status === "waiting") {
            // the beat's camera and effects carry on while the clip is made, up to the wait's end
            const wait = Math.min(budget, VOICE_WAIT_SECONDS - pending.waited);
            pending.waited += wait;
            remaining = Math.max(0, remaining - wait);
            budget -= wait;
            if (pending.waited < VOICE_WAIT_SECONDS) return;
          }
          const { line } = pending;
          pending = null;
          remaining = Math.max(remaining, status === "ready" ? say(line) : show(line));
        }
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
      if (speed !== 1) voice?.stop();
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
      return next >= received.length && steps.length === 0 && remaining <= 0 && pending === null && !arranging;
    },
  };
}
