import type { SeatId } from "@ig/core/domain";

/**
 * An effect of any module: the shared kinds (`Effect`), or a module's own. The Director and the stage pass effects
 * through without reading them; the module's places read them.
 */
export interface AnyEffect {
  readonly type: string;
}

/**
 * Where the picture closes in: `true` on the last shot's subject, or on these seats and on things the place itself
 * knows by name (`at`). `blur`: how much the rest blurs, 0 to 1 (the place's own amount if absent).
 */
export type Focus = boolean | { readonly seats: readonly SeatId[]; readonly at?: readonly string[]; readonly blur?: number };

/**
 * A beat: one step of what the screen does (glossary). The Director plays beats one at a time;
 * a module's presenter makes them from its events (ADR 24). Nothing here knows a game. A module may give
 * its beats effects and shots of its own (`E`, `S`).
 */
export interface Beat<E extends AnyEffect = Effect, S extends Shot = Shot> {
  /** The place this beat plays in, by the id its module registered. Absent: stay where we are. */
  readonly place?: string;
  /** Where the camera goes. Absent: it stays. */
  readonly shot?: S;
  /** Text shown while the beat plays; its reading time is the least the beat lasts. */
  readonly line?: Line;
  /** Changes to the place, in order. A place ignores effects it has no use for. */
  readonly effects?: readonly E[];
  /** The least time the beat lasts, in seconds, whatever else it holds. */
  readonly seconds?: number;
  /**
   * The picture closes in on its subject: the edges darken and everything nearer or farther blurs, the subject
   * stays sharp. Absent or false: the picture eases back to normal.
   */
  readonly focus?: Focus;
  /** A camera moment: the overlay's standing parts (cards, labels) step aside. */
  readonly cinematic?: boolean;
  /** A change of place happens at once, with no veil between the two. */
  readonly cut?: boolean;
}

/**
 * A camera framing: a named one of the place's, or on one seat's orb. `near`: come in close on that
 * seat, slowly (something is about to happen to it); a place with no such framing gives its usual one.
 */
export type Shot = { readonly name: string } | { readonly seat: SeatId; readonly near?: boolean };

/**
 * How a line is shown: said aloud by an orb, an aside to the audience, the narrator, or a full-screen card.
 * `host`: from the host of a social episode, signed with the host's name (`speaker`). `whisper`: said to one seat
 * (`to`). `choice`: what a seat has decided, told to the audience alone.
 */
export type LineKind = "said" | "host" | "aside" | "narration" | "card" | "whisper" | "choice";

export interface Line {
  readonly kind: LineKind;
  /** Whose line it is; narration and cards have none. */
  readonly seat?: SeatId;
  /** Whom a whisper is for. */
  readonly to?: SeatId;
  /** Who a line with no seat is signed with, such as the host's name. */
  readonly speaker?: string;
  readonly text: string;
  /** A short note under the speaker's name, such as who hears it. */
  readonly note?: string;
  /**
   * Set when this is one caption of a voiced line, shown like a film subtitle (at most two lines, no quote marks):
   * which caption it is, and the whole line it belongs to.
   */
  readonly caption?: { readonly index: number; readonly whole: string };
}

/**
 * A change a beat makes to its place. The kinds are shared by every module's places:
 *   speak     the seat's orb has the floor (others may turn to it)
 *   look      the seat's orb turns to another seat's, or to the camera
 *   out       the seat leaves play, for good
 *   wake      whatever is worked at in this place wakes (true) or settles (false)
 *   light     the place's light turns to a named state (for example day or night)
 *   present   which seats are in the place from now on
 *   host      the host of a social episode speaks, this many words (a place may answer, as a wave through it)
 *   title     what the seat's nameplate says under its name from now on (null: the name alone)
 */
export type Effect =
  | { readonly type: "speak"; readonly seat: SeatId | null }
  | { readonly type: "look"; readonly seat: SeatId; readonly at: SeatId | "camera" }
  | { readonly type: "out"; readonly seat: SeatId }
  | { readonly type: "wake"; readonly on: boolean }
  | { readonly type: "light"; readonly name: string }
  | { readonly type: "present"; readonly seats: readonly SeatId[] }
  | { readonly type: "host"; readonly words: number }
  | { readonly type: "title"; readonly seat: SeatId; readonly title: Title | null };

/**
 * The second line of a seat's nameplate (glossary): a mark and a word for what the seat is in this game.
 * The module chooses both; the kit only draws them.
 */
export interface Title {
  readonly mark: Mark;
  readonly text: string;
}

/**
 * A mark: a small sign painted with a brush, as its strokes. It is drawn in a square whose corners are
 * (0, 0), top left, and (1, 1), bottom right; a stroke's width is a share of that square's side.
 */
export interface Mark {
  /** How wide a stroke is unless it says otherwise. */
  readonly width: number;
  readonly strokes: readonly Stroke[];
}

export type Point = readonly [x: number, y: number];

/**
 *   line     one pull of the brush through the points: straight from the first to the last when there are two,
 *            a smooth curve through them when there are more. `taper`: how full the brush is as it lands and as it
 *            lifts (1: its whole width; near 0: a point)
 *   shape    a filled outline
 *   dot      a filled disc
 */
export type Stroke =
  | { readonly line: readonly Point[]; readonly width?: number; readonly taper?: readonly [land: number, lift: number] }
  | { readonly shape: readonly Point[] }
  | { readonly dot: Point; readonly radius: number };
