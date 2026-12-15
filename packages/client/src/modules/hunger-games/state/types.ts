import type { CoreEvent, FloorEvent, RequestId, Seat, SeatId } from "@ig/core/domain";
import type { DeathCause, HungerGamesEvent, Item, PodKind, SectorId } from "@ig/hunger-games/contract";
import type { Move, Spot } from "../beats.ts";

/** Every event a Hunger Games episode's feed can carry. */
export type Shown = HungerGamesEvent | CoreEvent | FloorEvent;
/** Narrows `Shown` to the event variant with type `T`. */
export type ShownOf<T extends Shown["type"]> = Extract<Shown, { type: T }>;

/** One tribute's presented board position, vitals, inventory, and kill tally. */
export interface Tribute extends Spot {
  readonly id: SeatId;
  readonly name: string;
  readonly alive: boolean;
  readonly hearts: number;
  readonly food: number;
  readonly items: readonly Item[];
  readonly kills: number;
}

/** A death the night held, with its cause once known. */
export interface HeldDeath {
  readonly tribute: SeatId;
  readonly cause: DeathCause | null;
}

/** An aside recorded and not yet aired, keyed by the request it came with. */
export interface HeldAside {
  readonly requestId: RequestId;
  readonly seat: SeatId;
  readonly text: string;
}

/** What a night has done that the arena hasn't shown yet: all of it is shown together on coming back (night_sky). */
export interface Night {
  readonly hunger: readonly ShownOf<"hunger">[];
  readonly hurts: readonly ShownOf<"damaged">[];
  readonly deaths: readonly HeldDeath[];
  readonly drops: readonly ShownOf<"items_dropped">[];
  /** The hexes muttations were sent to, one list per sending. */
  readonly stirs: readonly (readonly string[])[];
  readonly leaves: readonly (readonly string[])[];
  readonly closed: readonly ShownOf<"hexes_closed">[];
  /** The Gamemakers' room is on screen. */
  readonly room: boolean;
}

/**
 * The Hunger Games as the screen has presented it so far: the client's own fold (ADR 24). It holds only what
 * this viewer's projection carried, and decides nothing.
 */
export interface HungerGamesScreen {
  readonly seats: readonly Seat[];
  readonly order: readonly SeatId[];
  readonly tributes: Readonly<Record<SeatId, Tribute>>;
  readonly day: number;
  readonly phase: string;
  readonly limits: { readonly hearts: number; readonly food: number; readonly items: number };
  /** Closed pods lying on each hex. */
  readonly pods: Readonly<Record<string, number>>;
  /** Every hex the Gamemakers have closed. */
  readonly closed: readonly string[];
  /** The day each closing sector began to close. */
  readonly closing: Readonly<Partial<Record<SectorId, number>>>;
  /** The last night the arena has been shown whole: the fog on its hexes is as old as that says. */
  readonly nights: number;
  /** Where muttations are, by the place the Gamemakers sent them to. */
  readonly mutts: Readonly<Record<string, readonly string[]>>;
  readonly night: Night;
  /** Moves held to be shown together: tributes stand where they stood until the next event that isn't a move. */
  readonly moves: readonly Move[];
  /** Who is in the conversation being shown. */
  readonly talking: readonly SeatId[];
  /** The items each tribute has out beside its orb, from its orders until used or night. */
  readonly out: Readonly<Record<SeatId, readonly PodKind[]>>;
  /** Asides recorded and not yet aired, in the order they were recorded. */
  readonly asides: readonly HeldAside[];
  /** A dead tribute's things, lying where it fell until its killer has chosen. */
  readonly fallen: Readonly<Record<SeatId, Spot & { readonly kinds: readonly PodKind[] }>>;
  /** The pods a dead tribute's things closed into, lying where it fell until the day is over. Counted in `pods` too. */
  readonly heaps: Readonly<Record<SeatId, Spot & { readonly count: number }>>;
  /** The first half of an event the engine splits (ADR 5), until its other half arrives. */
  readonly split: {
    readonly sponsor?: ShownOf<"sponsor_food">;
    readonly sprung?: ShownOf<"trap_sprung">;
    readonly died?: ShownOf<"died">;
  };
  readonly winner: SeatId | null;
}

/** Empty night queue with nothing held back from the arena. */
export const QUIET: Night = { hunger: [], hurts: [], deaths: [], drops: [], stirs: [], leaves: [], closed: [], room: false };

/** Returns a fresh initial `HungerGamesScreen` prior to `episode_started`. */
export function initialScreen(): HungerGamesScreen {
  return {
    seats: [], order: [], tributes: {}, day: 0, phase: "setup",
    limits: { hearts: 3, food: 3, items: 3 },
    pods: {}, closed: [], closing: {}, nights: 0, mutts: {}, night: QUIET,
    moves: [], talking: [], out: {}, asides: [], fallen: {}, heaps: {}, split: {}, winner: null,
  };
}
