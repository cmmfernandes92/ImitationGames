import * as THREE from "three";
import { HEIGHTS, SIZES, type Composition, type Height, type Size } from "./coverage.ts";
import { tally, type Candidate, type Composed, type Ctx } from "./context.ts";
import { CLEAR, type Guards } from "./guards.ts";
import type { Lens } from "./lens.ts";
import { TAU, V, deg, flatAngle, isMany, list, rad, sideOf } from "./maths.ts";
import type { Roles, Subject, World } from "./world.ts";

/** Bearings tried round the pivot. */
const BEARINGS = 48;
/** How a composition nothing passes is eased, in turn: higher, and further off (null: as it is). */
export const RELAX: readonly (Ease | null)[] = [null, { height: ["above", "high"], further: 1.6 }, { height: ["high", "top"], further: 2.6 }];
/** Only the best this many cameras are asked what stands right in front of the lens. */
const CLUTTER_ASKED = 16;

/** A composition eased: its heights, and how much further off. */
export interface Ease {
  readonly height: readonly Height[];
  readonly further: number;
}

/** A size as a share of the picture's height; NaN for none (as an unset size reads). */
const sizeShare = (size: Size | null | undefined): number => (size ? SIZES[size] : NaN);
/** The one subject a role names, if it names one. */
const one = (roles: Roles, role: string | undefined): Subject | null => {
  const it = role ? roles[role] : null;
  return it && !isMany(it) ? it : null;
};

/** Candidate cameras for a composition, and their costs. */
export interface Scoring {
  /** A composition with its roles filled. */
  compose(F: Composition, roles: Roles): Composed;
  /** How far off a subject of that composition's size stands, metres. */
  sizeDistance(Q: Composed): number;
  /** Every camera round the pivot this composition allows, best first. */
  candidates(F: Composition, roles: Roles, ctx: Ctx): Candidate[];
  /** A composition eased: the camera higher and further off (its size kept as a wish only). */
  relax(F: Composition, ease: Ease, roles: Roles, ctx: Ctx): Composition;
}

export function createScoring(world: World, lens: Lens, guards: Guards): Scoring {
  function compose(F: Composition, roles: Roles): Composed {
    const see = F.see.flatMap((role) => list(roles[role])), face = one(roles, F.face);
    const lead = F.lead ?? 0, k = 2 * Math.tan(lens.fovV() / 2) * lens.camera.aspect;
    const aim = (p: THREE.Vector3, out = V()) => {
      let turn = 0;
      if (lead && face?.facing) {
        // how much it looks to the picture's right, from here: that much room is left on that side of it
        const fx = face.at.x - p.x, fz = face.at.z - p.z, l = Math.hypot(fx, fz) || 1;
        const s = (face.facing.x * -fz + face.facing.z * fx) / l;
        turn = Math.atan(lead * Math.max(-1, Math.min(1, s / 0.5)) * k);
      }
      return lens.aimAt(p, see, out, turn);
    };
    return { F, see, face, aim };
  }

  const sizeDistance = (Q: Composed): number => (2 * (Q.face ?? Q.see[0]!).radius) / (sizeShare(Q.F.size) * lens.fovV());

  /** One camera for one composition: refused (with why), or where it looks and what it costs. */
  function judge(Q: Composed, c: THREE.Vector3, roles: Roles, ctx: Ctx): { readonly fail: string } | { readonly aim: THREE.Vector3; readonly cost: number } {
    const why = guards.guard(c, ctx);
    if (why) return { fail: why };
    const { F, see, face } = Q, aim = Q.aim(c);
    if (!lens.project(c, aim, see).every(lens.whole)) return { fail: "frame" };
    for (const it of see) if (guards.orbsBlock(c, it, ctx.orbs)) return { fail: "hidden" };
    // nobody else looming in the picture: an orb that is not a subject, big and near the lens, is a blot
    if (guards.looms(c, aim, see, ctx)) return { fail: "loom" };
    // nothing of the place between the lens and them (roughly: the exact question waits)
    if (guards.scenery(c, see, true)) return { fail: "blocked" };
    let cost = 0;
    if (face?.facing) {
      const a = flatAngle(face.facing, c.clone().sub(face.at));
      cost += Math.max(0, a - rad(F.within ?? 32)) / rad(20);
      if (a > rad(105)) cost += 4;
    } else if (face?.rest) {
      // it looks into the lens wherever that is: better from where it need not turn far to do so
      cost += (0.4 * Math.max(0, flatAngle(face.rest, c.clone().sub(face.at)) - rad((F.within ?? 32) + 15))) / rad(20);
    }
    const X = one(roles, F.over);
    if (F.over && X) {
      const Y = face ?? see.find((s) => s !== X);
      if (Y) {
        const a = flatAngle(X.at.clone().sub(Y.at), c.clone().sub(X.at));
        cost += Math.abs(a - rad(F.overAngle ?? 26)) / rad(14);
        if (c.distanceTo(X.at) > c.distanceTo(Y.at)) cost += 4;
      }
    }
    const main = (face ?? see[0])!;
    if (F.size) {
      const s = lens.projectOne(c, aim, main);
      cost += Math.abs(Math.log((s.r * 2) / SIZES[F.size])) * 3;
    }
    if (F.side && see.length > 1) {
      const across = see[1]!.at.clone().sub(see[0]!.at), m = see[0]!.at.clone().add(see[1]!.at).multiplyScalar(0.5);
      cost += Math.abs(Math.cos(flatAngle(across, c.clone().sub(m)))) * 2.5;
    }
    const wants: Readonly<Record<string, number>> = F.include && isMany(F.include) ? Object.fromEntries(F.include.map((r) => [r, 0.7])) : (F.include ?? {});
    for (const [role, weight] of Object.entries(wants)) for (const it of list(roles[role])) if (!lens.seen(lens.projectOne(c, aim, it))) cost += weight;
    if (F.behind) {
      const L = world.landmark(F.behind);
      if (L) {
        const s = lens.projectOne(c, aim, { at: L, radius: 0.5 });
        const ok = !s.behind && s.x > 0.1 && s.x < 0.9 && s.y > 0.02 && s.y < 0.75 && c.distanceTo(L) > c.distanceTo(main.at) + 1;
        cost += ok ? 0 : 1.5;
      }
    }
    // a spot that is to be seen (where somebody is going) is better not behind scenery
    for (const it of see) if (it.spot && world.blocked(c, it.at, true)) cost += 1.5;
    // the sun at the camera's back: faces lit
    const toward = c.clone().sub(ctx.pivot).setY(0).normalize(), sun = V(world.sun.x, 0, world.sun.z).normalize();
    cost += (1 - toward.dot(sun)) * 0.3;
    // no other orb growing out of its rim
    if (!main.spot) cost += guards.rims(c, aim, main, see, ctx) * 1.5;
    // its side of the line kept
    if (ctx.line && sideOf(ctx.line, c) * ctx.line.side < 0) cost += ctx.line.weight;
    // not the picture this subject had the last time this coverage filmed it: the same speaker twice is seen from two places
    if (ctx.before && flatAngle(c.clone().sub(main.at), ctx.before) < rad(40)) cost += 0.6;
    if (ctx.previous) {
      const P = ctx.previous;
      // no cut to almost the picture there was: the same place, or the same subject from under thirty degrees off at much the same size
      if (c.distanceTo(P.position) < 1.2) cost += 1.5;
      else if (ctx.same) {
        const k = c.distanceTo(main.at) / Math.max(0.1, P.position.distanceTo(main.at));
        if (flatAngle(c.clone().sub(main.at), P.position.clone().sub(main.at)) < rad(30) && k > 0.67 && k < 1.5) cost += 1.5;
      } else if (ctx.looked) cost += 0.25 * Math.max(0, 1 - flatAngle(aim.clone().sub(c), ctx.looked) / rad(45)); // nor the same backdrop behind somebody else
    }
    return { aim, cost };
  }

  /** The distance a composition with no size is filmed from: far enough to have everyone seen round the pivot. */
  const reach = (Q: Composed, ctx: Ctx) => Math.max(2.6, Math.max(...Q.see.map((s) => Math.hypot(s.at.x - ctx.pivot.x, s.at.z - ctx.pivot.z))) * 1.15 + 1.6);

  return {
    compose,
    sizeDistance,
    relax(F, ease, roles, ctx) {
      const Q = compose(F, roles);
      const base = F.distance ?? (F.size ? [sizeDistance(Q)] : [reach(Q, ctx)]);
      const d = Math.max(...base) * ease.further;
      return { ...F, height: ease.height, distance: [d * 0.8, d, d * 1.3, d * 1.7], size: null, within: Math.max(F.within ?? 32, 60) };
    },
    candidates(F, roles, ctx) {
      const Q = compose(F, roles);
      const base = F.size ? sizeDistance(Q) : reach(Q, ctx);
      const radii = F.distance ?? (F.radii ?? [0.85, 1, 1.25, 1.6, 2.1]).map((k) => base * k);
      const heights = [F.height ?? "eye"].flat().flatMap((name) => HEIGHTS[name]);
      const out: Candidate[] = [];
      for (let i = 0; i < BEARINGS; i++) {
        const az = (i / BEARINGS) * TAU;
        for (const r of radii) {
          for (const h of heights) {
            const c = V(ctx.pivot.x + Math.sin(az) * r, 0, ctx.pivot.z + Math.cos(az) * r);
            c.y = Math.max(world.ground(c.x, c.z) + CLEAR, ctx.ground + h);
            const j = judge(Q, c, roles, ctx);
            if ("fail" in j) tally(ctx.fails, j.fail);
            else out.push({ c, az, r, y: c.y, aim: j.aim, cost: j.cost });
          }
        }
      }
      out.sort((a, b) => a.cost - b.cost);
      // the best few, asked what stands right in front of the lens: leaves, stone
      if (world.near) {
        const top = out.slice(0, CLUTTER_ASKED);
        for (const k of top) k.cost += guards.clutter(k.c, k.aim) * 0.7;
        top.sort((a, b) => a.cost - b.cost);
        out.splice(0, top.length, ...top);
      }
      return out;
    },
  };
}

/** The best cameras of the best `n` bearings (`each` of each bearing), best first. */
export function spread(cameras: readonly Candidate[], n: number, each = 2): Candidate[] {
  const had = new Map<number, number>(), out: Candidate[] = [];
  for (const k of cameras) {
    const key = Math.round(deg(k.az)), seen = had.get(key) ?? 0;
    if (seen >= each || (!seen && had.size >= n)) continue;
    had.set(key, seen + 1);
    out.push(k);
  }
  return out;
}
