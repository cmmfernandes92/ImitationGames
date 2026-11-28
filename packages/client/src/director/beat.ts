import type { SeatId } from "@ig/core/domain";

/**
 * A beat: one step of what the screen does (glossary). The Director plays beats one at a time;
 * a module's presenter makes them from its events (ADR 24). Nothing here knows a game.
 */
export interface Beat {
  /** The place this beat plays in, by the id its module registered. Absent: stay where we are. */
  readonly place?: string;
  /** Where the camera goes. Absent: it stays. */
  readonly shot?: Shot;
  /** Text shown while the beat plays; its reading time is the least the beat lasts. */
  readonly line?: Line;
  /** Changes to the place, in order. A place ignores effects it has no use for. */
  readonly effects?: readonly Effect[];
  /** The least time the beat lasts, in seconds, whatever else it holds. */
  readonly seconds?: number;
  /**
   * The picture closes in on the shot's subject: the edges darken and everything nearer or farther
   * blurs heavily, the subject stays sharp. Absent: the picture eases back to normal.
   */
  readonly focus?: boolean;
}

/**
 * A camera framing: a named one of the place's, or on one seat's orb. `near`: come in close on that
 * seat, slowly (something is about to happen to it); a place with no such framing gives its usual one.
 */
export type Shot = { readonly name: string } | { readonly seat: SeatId; readonly near?: boolean };

/** How a line is shown: said aloud by an orb, an aside to the audience, the narrator, or a full-screen card. */
export type LineKind = "said" | "aside" | "narration" | "card";

export interface Line {
  readonly kind: LineKind;
  /** Whose line it is; narration and cards have none. */
  readonly seat?: SeatId;
  readonly text: string;
  /** A short note under the speaker's name, such as who hears it. */
  readonly note?: string;
}

/**
 * A change a beat makes to its place. The kinds are shared by every module's places:
 *   speak     the seat's orb has the floor (others may turn to it)
 *   look      the seat's orb turns to another seat's, or to the camera
 *   out       the seat leaves play, for good
 *   wake      whatever is worked at in this place wakes (true) or settles (false)
 *   light     the place's light turns to a named state (for example day or night)
 *   present   which seats are in the place from now on
 */
export type Effect =
  | { readonly type: "speak"; readonly seat: SeatId | null }
  | { readonly type: "look"; readonly seat: SeatId; readonly at: SeatId | "camera" }
  | { readonly type: "out"; readonly seat: SeatId }
  | { readonly type: "wake"; readonly on: boolean }
  | { readonly type: "light"; readonly name: string }
  | { readonly type: "present"; readonly seats: readonly SeatId[] };
