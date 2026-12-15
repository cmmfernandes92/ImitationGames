import type * as THREE from "three";

/** Something round in the picture: where its middle is and how big it is, metres. */
export interface Round {
  readonly at: THREE.Vector3;
  readonly radius: number;
}

/**
 * A subject the cinematographer films: an orb, or a spot to be seen (where somebody is going). The place makes
 * them; the cinematographer only reads them.
 */
export interface Subject extends Round {
  /** Who or what it is: orbs are told apart by it. */
  readonly id: string;
  /** The height of the ground under it, metres. */
  readonly ground: number;
  /** Which way it faces (unit, flat). Null: it faces the camera, wherever that is. */
  readonly facing: THREE.Vector3 | null;
  /** When it faces the camera: the way it looks when it looks at nothing (unit, flat). */
  readonly rest?: THREE.Vector3 | null;
  /** True: a spot on the ground to be seen, not an orb. It need only be in the picture, and it hides nothing. */
  readonly spot?: boolean;
}

/** Who plays each role of a coverage: one subject, or several. */
export type Roles = Readonly<Record<string, Subject | readonly (Subject | null | undefined)[] | null | undefined>>;

/**
 * What a place answers about itself for the cinematographer: where its orbs are, where a camera may stand, and
 * what hides what. It decides no framing; it only answers. A place's own world may answer more (for its named
 * framings); this is all the cinematographer asks.
 */
export interface World {
  /** Every orb standing. None may hide a subject, loom in the picture, or have a camera within a metre of it. */
  subjects(): readonly (Subject | null)[];
  /** A point the place knows by name, for a composition's `behind`; null if it has none of that name. */
  landmark(name: string): THREE.Vector3 | null;
  /** The height of the ground at (x, z), metres. */
  ground(x: number, z: number): number;
  /** Toward the sun (unit; live): only its ground plan is read. */
  readonly sun: { readonly x: number; readonly z: number };
  /** Why no camera may stand at `p` (ground, walls, fog, scenery, …), or null if one may. */
  allowed(p: THREE.Vector3): string | null;
  /** True if scenery stands between two points. `rough`: the quick answer, asked often; else the exact one, asked last. */
  blocked(a: THREE.Vector3, b: THREE.Vector3, rough?: boolean): boolean;
  /** True if something stands within `metres` of `p` the way `dir` (unit) goes: what would fill the lens. */
  near?(p: THREE.Vector3, dir: THREE.Vector3, metres: number): boolean;
  /** What lies about that is nobody: it should not sit at a subject's rim. */
  things?(): readonly Round[];
}
