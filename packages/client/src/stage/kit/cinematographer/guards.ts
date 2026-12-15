import type * as THREE from "three";
import type { Ctx } from "./context.ts";
import type { Lens } from "./lens.ts";
import { V } from "./maths.ts";
import type { Round, Subject, World } from "./world.ts";

/** No camera nearer an orb than this, metres. */
export const NEAREST = 1.0;
/** No camera lower over the ground than this, metres. */
export const CLEAR = 0.45;
/** An orb that is not a subject may stand in the picture only smaller than this (its radius, a share of the height). */
const LOOM = 0.09;
/** A few sight lines across the picture's middle and lower part (shares of the half frame), asked for clutter. */
const LENS: readonly (readonly [number, number])[] = [[-0.55, -0.35], [0, -0.55], [0.55, -0.35], [0, 0.1], [-0.8, 0.1], [0.8, 0.1]];

/** The questions no camera may fail, and the picture's blots: asked of every camera and every point of a move. */
export interface Guards {
  /** Why no camera may be at `p` (null: one may): the place's own reasons, or an orb too near. */
  guard(p: THREE.Vector3, ctx: Pick<Ctx, "orbs">): string | null;
  /** True if an orb other than `it` stands in the way from `p` to it, covering much of it. */
  orbsBlock(p: THREE.Vector3, it: Subject, orbs: readonly Subject[]): boolean;
  /** Scenery in the way of any of the orbs among `items` (the place's question; the exact one is the slow one). */
  scenery(p: THREE.Vector3, items: readonly Subject[], rough?: boolean): boolean;
  /** True if an orb that is not one of `see` stands big in the picture from `p` looking at `aim`. */
  looms(p: THREE.Vector3, aim: THREE.Vector3, see: readonly Subject[], ctx: Pick<Ctx, "orbs">): boolean;
  /** How many orbs not of `see`, and things lying about, touch `it`'s rim in the picture. */
  rims(p: THREE.Vector3, aim: THREE.Vector3, it: Subject, see: readonly Subject[], ctx: Pick<Ctx, "orbs" | "things">): number;
  /** How many sight lines across the picture meet scenery within a couple of metres of the lens. */
  clutter(p: THREE.Vector3, aim: THREE.Vector3): number;
}

export function createGuards(world: World, lens: Lens): Guards {
  function orbsBlock(p: THREE.Vector3, it: Subject, orbs: readonly Subject[]): boolean {
    if (it.spot) return false;
    const d = it.at.clone().sub(p), L = d.length();
    d.divideScalar(L);
    for (const o of orbs) {
      if (o.id === it.id) continue;
      const w = o.at.clone().sub(p), t = w.dot(d);
      if (t <= 0.05 || t >= L - it.radius) continue;
      if (w.addScaledVector(d, -t).length() < o.radius + 0.6 * it.radius * (t / L)) return true;
    }
    return false;
  }

  return {
    guard(p, ctx) {
      const why = world.allowed(p);
      if (why) return why;
      for (const o of ctx.orbs) if (o.at.distanceTo(p) < NEAREST) return "orb";
      return null;
    },
    orbsBlock,
    scenery: (p, items, rough = false) => items.some((it) => !it.spot && world.blocked(p, it.at, rough)),
    looms(p, aim, see, ctx) {
      const extras = ctx.orbs.filter((o) => !see.some((s) => s.id === o.id) && o.at.distanceTo(p) < 4);
      return extras.length > 0 && lens.project(p, aim, extras).some((s) => !s.behind && s.r > LOOM && s.x + s.rx > 0 && s.x - s.rx < 1 && s.y + s.r > 0 && s.y - s.r < 1);
    },
    rims(p, aim, it, see, ctx) {
      const others: Round[] = [...ctx.orbs.filter((o) => !see.some((s) => s.id === o.id)), ...ctx.things];
      if (!others.length) return 0;
      const s = lens.projectOne(p, aim, it);
      return lens.project(p, aim, others).filter((o) => !o.behind && Math.hypot((o.x - s.x) * lens.camera.aspect, o.y - s.y) < s.r + o.r + 0.02).length;
    },
    clutter(p, aim) {
      lens.point(p, aim);
      let n = 0;
      for (const [x, y] of LENS) {
        const d = V(x, y, 0.5).unproject(lens.camera).sub(p).normalize();
        if (world.near?.(p, d, 2.6)) n++;
      }
      return n;
    },
  };
}
