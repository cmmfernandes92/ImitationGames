import type * as THREE from "three";
import type { Composition } from "./coverage.ts";
import type { GroundLine } from "./maths.ts";
import type { Round, Subject } from "./world.ts";

/** What was refused while a take was sought, by why (counts), and notes (strings): for looking at, never for choosing. */
export type Fails = Record<string, number | string>;
/** Counts one more refusal of this kind. */
export const tally = (fails: Fails, why: string): void => {
  const was = fails[why];
  fails[why] = (typeof was === "number" ? was : 0) + 1;
};

/** The camera a take begins from, when it carries on from the last one: a take, or any framing. */
export interface Previous {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  /** The coverage it was a take of, by name. */
  readonly coverage?: string;
  /** Whose face it was on, by subject id. */
  readonly face?: string;
}

/** The line not to cross (the 180 degree rule): the side the camera was on, and how much keeping to it matters. */
export interface ActionLine extends GroundLine {
  readonly side: number;
  readonly weight: number;
}

/** One take's search: what every guard and score of it reads. */
export interface Ctx {
  readonly orbs: readonly Subject[];
  readonly things: readonly Round[];
  readonly fails: Fails;
  readonly previous: Previous | null;
  /** What the camera goes round, and the height of the ground there, metres. */
  readonly pivot: THREE.Vector3;
  readonly ground: number;
  /** True: the camera was last on the same face. */
  readonly same: boolean;
  /** Which way the camera last looked. */
  readonly looked: THREE.Vector3 | null;
  readonly line: ActionLine | null;
  /** Where this coverage last began on this subject, from it (null: not lately). */
  before: THREE.Vector3 | null;
  /** True if the last move refused was refused by a hard guard (the camera could not be there at all). */
  hard?: boolean;
}

/** A composition with its roles filled: who is seen, whose face, and where to look from a point to have them as it asks. */
export interface Composed {
  readonly F: Composition;
  readonly see: readonly Subject[];
  readonly face: Subject | null;
  aim(p: THREE.Vector3, out?: THREE.Vector3): THREE.Vector3;
}

/** A camera round the pivot: its bearing (radians), distance and height. */
export interface Waypoint {
  readonly az: number;
  readonly r: number;
  readonly y: number;
}
/** A camera a composition allows, with where it looks and what it costs. */
export interface Candidate extends Waypoint {
  readonly c: THREE.Vector3;
  readonly aim: THREE.Vector3;
  cost: number;
}
/** A way from one camera to another round the pivot. */
export interface Way {
  readonly a: Waypoint;
  readonly b: Waypoint;
  readonly way: number;
  readonly bulge: number;
  readonly hump: number;
  readonly cost: number;
}

/** Where the camera is along a move, `e` from 0 to 1. */
export type Path = (e: number, out?: THREE.Vector3) => THREE.Vector3;
/** Where the camera looks from `p`, `e` along a move. */
export type Aim = (p: THREE.Vector3, e: number, out?: THREE.Vector3) => THREE.Vector3;
