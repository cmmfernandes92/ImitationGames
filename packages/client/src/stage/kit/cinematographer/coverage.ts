import type { Roles } from "./world.ts";

/** How tall the face subject stands in the picture, as a share of the picture's height. */
export type Size = "close" | "medium" | "wide";
/** How high the camera stands over the subjects' ground. */
export type Height = "level" | "low" | "eye" | "above" | "high" | "top";

/** Each size, as a share of the picture's height. */
export const SIZES: Readonly<Record<Size, number>> = { close: 0.32, medium: 0.22, wide: 0.1 };
/** Each height: the two tried over the subjects' ground, metres. `level`: the lens as high as they are; `above`: a little over them, looking down past them. */
export const HEIGHTS: Readonly<Record<Height, readonly [number, number]>> = {
  level: [0.45, 0.6],
  low: [0.55, 0.85],
  eye: [0.65, 1.0],
  above: [1.25, 1.75],
  high: [1.8, 2.6],
  top: [3.4, 4.6],
};

/** How the subjects sit in the picture, in words relative to them, never to the place. Roles are a coverage's. */
export interface Composition {
  /** Roles that must be in the picture, whole, in the band between the cards and the words, not hidden. */
  readonly see: readonly string[];
  /** The role whose face is seen. */
  readonly face?: string;
  /** How far off its facing the camera may stand, degrees (default 32). */
  readonly within?: number;
  /** The role whose shoulder the camera looks over, at `face` (it is nearer, a little to one side). */
  readonly over?: string;
  /** The angle off the line between them that an over-the-shoulder camera stands at, degrees (default 26). */
  readonly overAngle?: number;
  /** How tall `face` (or the first seen) stands in the picture. */
  readonly size?: Size | null;
  /** The camera over the subjects' ground: one height or several (default `eye`). */
  readonly height?: Height | readonly Height[];
  /** The distances from the pivot tried, metres (default: from `size`, or from how far apart the seen are). */
  readonly distance?: readonly number[];
  /** When `distance` is not given: the shares of the worked-out distance tried (default 0.85, 1, 1.25, 1.6, 2.1). */
  readonly radii?: readonly number[];
  /** True: across the line between the first two seen (a two-shot). */
  readonly side?: boolean;
  /** How far off the middle `face` is set, a share of the width, leaving room the way it looks. */
  readonly lead?: number;
  /** Roles wanted in the picture too, if it can be had: a list (each 0.7), or how much each matters. */
  readonly include?: readonly string[] | Readonly<Record<string, number>>;
  /** A landmark of the place wanted behind the subject, if it can be had (see `World.landmark`). */
  readonly behind?: string;
}

/** Round the pivot from the start's composition to the end's. */
export interface Orbit {
  readonly kind: "orbit";
  /** The smallest turn, degrees (default 40). */
  readonly least?: number;
  /** The largest turn, degrees (default 200). */
  readonly most?: number;
}
/** Straight in, the same angle all the way. */
export interface Push {
  readonly kind: "push";
  /** Where it ends, as a share of the distance it starts at. */
  readonly push: number;
}
/** Round its subject a little, rising. */
export interface Arc {
  readonly kind: "arc";
  /** Degrees round, for a beat of eight seconds: a longer one goes further, a shorter one less. */
  readonly arc: number;
  /** Metres it rises. */
  readonly rise?: number;
  /** The distance it ends at, as a share of the one it starts at. */
  readonly closer?: number;
}
/** How the camera moves while the beat lasts. */
export type Move = Orbit | Push | Arc;

/**
 * After a take of one of these coverages on the same subject, the camera is not cut: it goes on from where it is,
 * round and out (or straight in) to this coverage's composition, if that is nearly as good as the best.
 */
export interface Carry {
  /** The coverages it carries on from, by name. */
  readonly from: readonly string[];
  /** The least and most it goes round, degrees (default 20 and 90). */
  readonly least?: number;
  readonly most?: number;
  /** The most it goes, metres a second on average (default 1.2). */
  readonly pace?: number;
  /** How much costlier than the best composition its end may be (default 0.8). */
  readonly worse?: number;
}

/** How a module films one kind of moment (glossary: Coverage). */
export interface Coverage {
  /** The moment's name, as the presenter names it. */
  readonly name: string;
  /** The roles it needs, each filled by the moment (`Roles`). */
  readonly roles: readonly string[];
  /** The composition it opens on. */
  readonly start: Composition;
  /** The composition it comes to rest on (an orbit from `start`). */
  readonly end?: Composition;
  /** How it moves. Absent, and no `end`: it holds still. */
  readonly move?: Move;
  /** The role the camera goes round (default: the middle of every orb seen). */
  readonly pivot?: string;
  /** Seconds before the beat's end by which the move has all but landed (default 1); it never quite stops. */
  readonly hold?: number;
  readonly carry?: Carry;
  /** What to change for these roles (two far apart are not filmed side by side), or null. */
  readonly variant?: (roles: Roles) => Partial<Omit<Coverage, "name" | "variant">> | null;
}
