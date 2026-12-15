import * as THREE from "three";
import { tally, type Aim, type Composed, type Ctx, type Path, type Waypoint } from "./context.ts";
import { CLEAR, type Guards } from "./guards.ts";
import type { Lens } from "./lens.ts";
import { V, clamp01, smooth } from "./maths.ts";
import type { Subject, World } from "./world.ts";

/** A move is asked of the hard guards every so many metres of its way. */
const STEP = 0.2;
/** The most points along a move the hard guards are asked at, and the fewest. */
const MOST_STEPS = 160;
const FEWEST_STEPS = 12;
/** Points along a move where the ground under it is sampled, to lift it over a rise. */
const GROUND_SAMPLES = 32;
/** Points along a move where the picture is checked (thirteen: 0 to 12). */
const PICTURES = 12;

/** Moves between cameras, and the checks a move must pass all along. */
export interface Paths {
  /** A way round the pivot from `a` to `b`: bearing, distance and height eased together; `bulge` swings it wider halfway, `hump` lifts it there. */
  round(ctx: Pick<Ctx, "pivot">, a: Waypoint, b: Waypoint, way: number, bulge?: number, hump?: number): Path;
  /** A way kept clear of the ground: where the land comes nearer than the clearance under it, that stretch is lifted, smoothly. */
  grounded(pos: Path): Path;
  /** Where to look along a move: as the start has it, turned to how the end has it across the second half. */
  looking(A: Composed, B: Composed): Aim;
  /** An aim that begins exactly as the picture there was (the camera at `p0` looking at `t0`), let go over the first half of the move. */
  carried(aim: Aim, p0: THREE.Vector3, t0: THREE.Vector3, see: readonly Subject[]): Aim;
  /**
   * True if a move passes the guards all along (what both ends see, always; what one end sees, near that end).
   * `keep`: others in the picture at the start that no orb may come in front of. `clean`: the subject no other orb
   * may come to touch the rim of, halfway and at the end. `straight`: a push straight at them.
   */
  passes(ctx: Ctx, pos: Path, aim: Aim, startSee: readonly Subject[], endSee: readonly Subject[], keep?: readonly Subject[], clean?: Subject | null, straight?: boolean): boolean;
}

export function createPaths(world: World, lens: Lens, guards: Guards): Paths {
  return {
    round: (ctx, a, b, way, bulge = 0, hump = 0) => (e, out = V()) => {
      const az = a.az + way * e, r = (a.r + (b.r - a.r) * e) * (1 + bulge * Math.sin(Math.PI * e));
      return out.set(ctx.pivot.x + Math.sin(az) * r, a.y + (b.y - a.y) * e + hump * Math.sin(Math.PI * e), ctx.pivot.z + Math.cos(az) * r);
    },

    grounded(pos) {
      const N = GROUND_SAMPLES, need = new Float32Array(N + 1), p = V();
      let any = false;
      for (let i = 0; i <= N; i++) {
        pos(i / N, p);
        const d = world.ground(p.x, p.z) + CLEAR - p.y;
        if (d > 0) {
          need[i] = d;
          any = true;
        }
      }
      if (!any) return pos;
      const at = (a: Float32Array, i: number) => a[Math.max(0, Math.min(N, i))]!;
      // (the stretch and a little to either side, then smoothed twice: kept in single precision, as the samples are)
      let lift = need.map((_, i) => Math.max(at(need, i - 2), at(need, i - 1), need[i]!, at(need, i + 1), at(need, i + 2)));
      for (let k = 0; k < 2; k++) {
        const was = lift;
        lift = was.map((_, i) => (at(was, i - 1) + 2 * was[i]! + at(was, i + 1)) / 4);
      }
      const lifted = lift;
      return (e, out = V()) => {
        pos(e, out);
        const x = clamp01(e) * N, i = Math.min(N - 1, Math.floor(x));
        out.y += lifted[i]! + (lifted[i + 1]! - lifted[i]!) * (x - i);
        return out;
      };
    },

    looking(A, B) {
      const _a = V(), _b = V();
      return (p, e, out = V()) => {
        if (A === B) return A.aim(p, out);
        const w = smooth((e - 0.35) / 0.55);
        const da = A.aim(p, _a).sub(p), db = B.aim(p, _b).sub(p), far = (da.length() + db.length()) / 2;
        return out.copy(da.normalize().lerp(db.normalize(), w).normalize()).multiplyScalar(far).add(p);
      };
    },

    carried(aim, p0, t0, see) {
      const mid = lens.aimAt(p0, see).sub(p0).normalize(), was = t0.clone().sub(p0).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(mid, was), _m = V(), _n = V();
      return (p, e, out = V()) => {
        const w = 1 - smooth(e / 0.5);
        aim(p, e, out);
        if (w <= 0) return out;
        const far = out.distanceTo(p);
        _n.copy(out).sub(p).normalize();
        lens.aimAt(p, see, _m).sub(p).normalize().applyQuaternion(q);
        return out.copy(_n.lerp(_m, w).normalize()).multiplyScalar(far).add(p);
      };
    },

    passes(ctx, pos, aim, startSee, endSee, keep = [], clean = null, straight = false) {
      const refuse = (why: string, hard = false) => {
        tally(ctx.fails, `move:${why}`);
        ctx.hard = hard;
        return false;
      };
      const p = V(), t = V(), q = V();
      // the hard guards, every STEP of the way, however long it is (at nine points first: most ways that fail, fail there)
      let length = 0;
      pos(0, q);
      for (let i = 1; i <= 8; i++) {
        const why = guards.guard(pos(i / 8, p), ctx);
        if (why) return refuse(why, true);
        length += p.distanceTo(q);
        q.copy(p);
      }
      const n = Math.min(MOST_STEPS, Math.max(FEWEST_STEPS, Math.ceil((length * 1.05) / STEP)));
      for (let i = 0; i <= n; i++) {
        const why = guards.guard(pos(i / n, p), ctx);
        if (why) return refuse(why, true);
      }
      // the picture, at thirteen points of it
      const both = startSee.filter((s) => endSee.includes(s));
      let veiled = 0;
      for (let i = 0; i <= PICTURES; i++) {
        const e = i / PICTURES;
        pos(e, p);
        aim(p, e, t);
        const must = [...both, ...(e <= 0.25 ? startSee.filter((s) => !both.includes(s)) : []), ...(e >= 0.85 ? endSee.filter((s) => !both.includes(s)) : [])];
        const at = lens.project(p, t, must);
        if (!at.every((s, k) => (must[k]!.spot ? lens.seen(s) : lens.whole(s)))) return refuse("frame");
        const ends = i < 2 || i > 10;
        // another orb or something of the place may pass before them on the way (a trunk), but not stay there, and not near either end
        if (must.some((it) => guards.orbsBlock(p, it, ctx.orbs)) && (ends || ++veiled > 2)) return refuse("hidden");
        if (keep.some((it) => lens.seen(lens.projectOne(p, t, it)) && guards.orbsBlock(p, it, ctx.orbs))) return refuse("hidden");
        if (guards.looms(p, t, [...startSee, ...endSee], ctx)) return refuse("loom");
        if (clean && (i === 6 || i === 12) && guards.rims(p, t, clean, must, ctx)) return refuse("rim");
        if (guards.scenery(p, must, true) && (ends || ++veiled > 2)) return refuse("blocked");
      }
      // and the slow question, at the two ends and halfway (a straight push in looks down one line all the way: its start answers for it)
      for (const e of straight ? [0] : [0, 0.5, 1]) if (guards.scenery(pos(e, p), both)) return refuse("scenery");
      return true;
    },
  };
}
