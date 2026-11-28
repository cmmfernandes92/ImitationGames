import * as THREE from "three";
import type { Look } from "../../cast/looks.ts";
import { makeOrb, type Orb } from "./orb.ts";
import { makePlinth } from "./plinth.ts";
import { STONES } from "./stone.ts";

/* ------------------------------------------------------------------ *
 * Whoever a place belongs to: an orb floating over its stand, a low
 * drum of dark granite. The same in every place.
 * ------------------------------------------------------------------ */

/** A layout's `resident`: its stand and its orb's size. */
export interface ResidentOptions {
  readonly plinth: { readonly radius: number; readonly height: number; readonly seed: number };
  readonly orb: { readonly radius: number; readonly seed: number };
}

export const RESIDENT: ResidentOptions = { plinth: { radius: 0.42, height: 0.5, seed: 6 }, orb: { radius: 0.4, seed: 5 } };

/** → { group (origin: the floor under the stand), seat (the stand), orb } */
export function seatResident(R: ResidentOptions, look: Look): { group: THREE.Group; seat: THREE.Mesh; orb: Orb } {
  // the plinth granite, its pores calmed: under raking moonlight they read as salt
  const stone = { ...STONES.plinth, pits: { scale: 45, amount: 0.35, threshold: 0.65 }, relief: { ...STONES.plinth.relief, pits: 0.0015 } };
  const seat = makePlinth({ ...R.plinth, stone });
  const orb = makeOrb({ stone: look.stone, eyes: look.eyes, ...R.orb });
  orb.group.position.y = R.plinth.height;
  const group = new THREE.Group();
  group.name = "resident";
  group.add(seat, orb.group);
  return { group, seat, orb };
}
