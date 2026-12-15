import type { Audience } from "./audience.ts";
import type { CoreEvent } from "./core-events.ts";
import type { Ending } from "./ending.ts";
import type { DomainEvent, Emission, EventEnvelope, EventPosition } from "./envelope.ts";
import type { FloorEvent, FloorRule } from "./floor.ts";
import type { SeatId } from "./ids.ts";
import type { Action, HostSpec, RequestSpec } from "./request.ts";
import type { Rng } from "./rng.ts";
import type { Seat } from "./seat.ts";

/** Every event in an episode's log: the core's, the shared floor events, and the module's own. */
export type EpisodeEvent<E extends DomainEvent> = E | CoreEvent | FloorEvent;

/** What a phase can do (ADR 4). Phases never touch the store, the transport or a clock. */
export interface PhaseContext<S, E extends DomainEvent, Cfg> {
  /** The current fold over the log. */
  state(): S;
  readonly round: number;
  readonly phase: string;
  readonly config: Cfg;
  readonly rng: Rng;
  /** Ask one seat. Only seats the module considers active may be asked. */
  ask<A>(seat: SeatId, spec: RequestSpec<A>): Promise<Action<A>>;
  /** Append one event. Throws to end the phase if the episode has just ended. */
  emit(event: E | FloorEvent, audience: Audience): void;
  /** Append an action's reasoning, visible to that seat only (ADR 7). Empty or missing text is skipped; AI seats write none (ADR 23). */
  reasoning(action: Action<unknown>, text: string | undefined): void;
  /** Append an action's aside, visible to the spectator only (ADR 8). Empty text is skipped. */
  aside(action: Action<unknown>, text: string): void;
  /**
   * Ask the host what comes next (ADR 28). Only while no seat is being asked; throws if the episode has no
   * host. Resolves with the host's answer, already valid for the spec's schema.
   */
  host<A>(spec: HostSpec<A>): Promise<A>;
  /** A command the host sent unprompted since the last call (close, switch the floor policy), taken once; undefined if none. */
  hostCommand(): unknown;
}

export type Phase<S, E extends DomainEvent, Cfg> = (ctx: PhaseContext<S, E, Cfg>) => Promise<void>;

/**
 * The one contract a module plugs in through (ADR 9). The core runs episodes of any module
 * and never knows what a game is or who won.
 */
export interface ModuleDefinition<S, E extends DomainEvent, Cfg, O> {
  readonly id: string;
  readonly kind: "game" | "social";
  readonly rulesetVersion: string;
  /** Validates and completes an episode config. Throws on a config the rules don't allow. */
  parseConfig(input: unknown): Cfg;
  /** Opening events, such as dealt roles. */
  setup(config: Cfg, seats: readonly Seat[], rng: Rng): readonly Emission<E>[];
  initialState(seats: readonly Seat[]): S;
  /** The fold. Receives every event in the log, including core and floor events. */
  apply(state: S, envelope: EventEnvelope<EpisodeEvent<E>>): S;
  /** The flow: the next phase to run, or null if there is none. */
  nextPhase(state: S): EventPosition | null;
  readonly phases: Readonly<Record<string, Phase<S, E, Cfg>>>;
  /** Whether a seat may be asked anything right now. The dead never act. */
  isActive(state: S, seat: SeatId): boolean;
  /** Run after every appended event. */
  checkEnd(state: S): Ending<O> | null;
  /** Events appended once the episode has ended, before `episode_ended` (for example a role reveal). */
  closing(state: S, ending: Ending<O>): readonly Emission<E>[];
  readonly floorRules: Readonly<Record<string, FloorRule>>;
  // TODO(ADR 21): prompt text comes through a module's prompt kit, outside this contract. The core
  // never calls rulesText, and the modules' kits have their own copy; remove it from the contract.
  /** The rules as agents read them. */
  rulesText(config: Cfg): string;
}
