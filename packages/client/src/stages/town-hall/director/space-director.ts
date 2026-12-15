import { lightStages, type LightStages } from './light-stages.ts';
import { spaceLevels, type SpaceLevels } from './space-levels.ts';
import { ROUND, SPACE_STATES, mixAt, nextState, type SpaceMix, type SpaceState } from './space-state.ts';

/** Everything the picture needs to know about one moment of the space. */
export interface SpaceFrame extends SpaceLevels {
  /** Scene time in seconds. */
  time: number;
  mix: SpaceMix;
  /** 0..1: how often solid pieces slip back toward code at rest. */
  unrest: number;
  light: LightStages;
}

/** How the space behaves when left to itself. Plain data for the panel. */
export interface ShiftSettings {
  /** The space shifts A → B → C → A on its own. */
  auto: boolean;
  /** How fast it shifts: 1 = the timings below, 2 = twice as fast. */
  speed: number;
  /** Seconds a state holds before it starts to go. */
  hold: number;
  /** Seconds a transition takes. */
  transition: number;
  /** 0..1: how much of the next state shows through while one holds. */
  overlap: number;
  /** 0..1: how restless solid matter is. */
  unrest: number;
}

export const DEFAULT_SHIFT: ShiftSettings = { auto: true, speed: 1, hold: 12, transition: 9, overlap: 0.5, unrest: 0.5 };

/** A value eased from one level to another over a stretch of scene time. */
interface Ramp {
  from: number;
  to: number;
  start: number;
  seconds: number;
}

const ease = (t: number) => t * t * (3 - 2 * t);

function rampAt(ramp: Ramp, time: number): number {
  if (ramp.seconds <= 0) return ramp.to;
  const t = Math.min(1, Math.max(0, (time - ramp.start) / ramp.seconds));
  return ramp.from + (ramp.to - ramp.from) * ease(t);
}

/**
 * The space's director: the only way to drive the space. Which state it is in,
 * how it moves between states, and how much light there is. Everything it
 * starts is anchored in scene time, and `frame(time)` is a pure read, so the
 * same time (after the same calls) always gives the same frame. (Not the
 * client's Director: this one only shifts the space, on the stage's own clock.)
 */
export class SpaceDirector {
  readonly shift: ShiftSettings;
  private now = 0;
  /** Auto shifting starts from this state at this time. */
  private anchor: { time: number; state: SpaceState } = { time: 0, state: 'A' };
  /** A triggered transition, or the position held when not shifting. */
  private held: { mix: SpaceMix; move: Ramp; since: number } = {
    mix: { from: 'A', to: 'B', progress: 0 },
    move: { from: 0, to: 0, start: 0, seconds: 0 },
    since: 0,
  };
  private light: Ramp = { from: 1, to: 1, start: 0, seconds: 0 };

  constructor(shift: Partial<ShiftSettings> = {}) {
    this.shift = { ...DEFAULT_SHIFT, ...shift };
  }

  /** Cut to a state and hold it. */
  setState(state: SpaceState): void {
    this.shift.auto = false;
    this.hold({ from: state, to: nextState(state), progress: 0 });
  }

  /** Start a transition from where the space is now to `state`, and hold there. */
  transitionTo(state: SpaceState, seconds = this.shift.transition / this.shift.speed): void {
    const from = this.dominantState();
    this.shift.auto = false;
    if (from === state) return this.setState(state);
    this.held = { mix: { from, to: state, progress: 0 }, move: { from: 0, to: 1, start: this.now, seconds }, since: this.now };
  }

  /** Hold a position on the round by hand: 0 = A, 1 = B, 2 = C, 3 = A again. Fractions are mid-transition. */
  scrub(round: number): void {
    this.shift.auto = false;
    this.hold(mixAt(round));
  }

  /** Let the space shift on its own from the state it is in now, or stop it there. */
  setAuto(auto: boolean): void {
    const state = this.dominantState();
    this.shift.auto = auto;
    if (auto) this.anchor = { time: this.now, state };
    else this.hold({ from: state, to: nextState(state), progress: 0 });
  }

  /** Change the shift speed without the space jumping to another point of its round. */
  setSpeed(speed: number): void {
    const elapsed = (this.now - this.anchor.time) * this.shift.speed;
    this.shift.speed = Math.max(0.01, speed);
    this.anchor.time = this.now - elapsed / this.shift.speed;
  }

  /** Set the light at once: 0 = total darkness, 1 = fully lit. */
  setLight(light: number): void {
    this.light = { from: light, to: light, start: this.now, seconds: 0 };
  }

  /** Ease the light to a level over `seconds` of scene time, from where it is now. */
  fadeLight(to: number, seconds: number): void {
    this.light = { from: rampAt(this.light, this.now), to, start: this.now, seconds };
  }

  /** The light right now: 0 = total darkness, 1 = fully lit. */
  get lightLevel(): number {
    return rampAt(this.light, this.now);
  }

  /** The current position as a number on the round (see `scrub`). */
  get round(): number {
    const mix = this.mixAt(this.now);
    return SPACE_STATES.indexOf(mix.from) + mix.progress;
  }

  frame(time: number): SpaceFrame {
    this.now = time;
    const mix = this.mixAt(time);
    const rested = this.shift.auto ? this.legAt(time).local : time - this.held.since - this.held.move.seconds;
    // The next state seeps in once the space has settled, and breathes.
    const ghost = this.shift.overlap * 0.16 * ease(Math.min(1, Math.max(0, rested / 5))) * (0.75 + 0.25 * Math.sin(time * 0.23));
    return {
      time,
      mix,
      unrest: this.shift.unrest,
      light: lightStages(rampAt(this.light, time)),
      ...spaceLevels(mix, time, ghost),
    };
  }

  private hold(mix: SpaceMix): void {
    this.held = { mix, move: { from: mix.progress, to: mix.progress, start: this.now, seconds: 0 }, since: this.now };
  }

  private dominantState(): SpaceState {
    const mix = this.mixAt(this.now);
    return mix.progress < 0.5 ? mix.from : mix.to;
  }

  /** Where auto shifting is at `time`: which leg of the round, and how many seconds into it. */
  private legAt(time: number): { index: number; local: number } {
    const leg = this.shift.hold + this.shift.transition;
    const elapsed = Math.max(0, (time - this.anchor.time) * this.shift.speed);
    const index = Math.floor(elapsed / leg);
    return { index, local: elapsed - index * leg };
  }

  private mixAt(time: number): SpaceMix {
    if (!this.shift.auto) {
      const progress = rampAt(this.held.move, time);
      // A finished transition rests in the state it reached.
      if (progress >= 1) return { from: this.held.mix.to, to: nextState(this.held.mix.to), progress: 0 };
      return { ...this.held.mix, progress };
    }
    const { index, local } = this.legAt(time);
    const start = Math.max(0, ROUND.indexOf(this.anchor.state));
    const from = ROUND[(start + index) % ROUND.length]!;
    const progress = Math.max(0, (local - this.shift.hold) / this.shift.transition);
    return { from, to: nextState(from), progress };
  }
}
