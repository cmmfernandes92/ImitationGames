import * as THREE from "three";
import type { Builder, Point, Triple } from "../builder.ts";
import type { Built } from "../emitters.ts";
import type { Materials } from "../materials.ts";

/* ------------------------------------------------------------------ *
 * Openings: what a wall is built around.
 *
 * A window, a fireplace, a door, a niche. Each one says how much of its
 * wall it takes (`reach`), so the slab cladding, the corbel bands and the
 * wall itself are built round whatever a layout declares, and each one
 * builds itself in its wall's frame:
 *
 *   x  along the wall, left to right as you face it from inside
 *   y  up
 *   z  out of the wall, into the room (the wall face is z = wall.c)
 *
 * `u` is the opening's centre, in metres from the wall's left end.
 * build() returns anchors and emitters in that same frame; the house
 * turns them into world space.
 * ------------------------------------------------------------------ */

const FRAME_W = 0.34; // the stones framing a window

/** What an opening needs to know of its wall: in the wall's frame it starts at x = a and its face is at z = c. */
export interface WallFace {
  readonly a: number;
  readonly c: number;
}

type Pair = readonly [number, number];
/** [u0, u1, y0, y1] on a wall's face. */
export type Panel = readonly [number, number, number, number];

/** How much of its wall an opening takes. */
export interface Reach {
  /** Panels the cladding leaves bare. */
  readonly skip: readonly Panel[];
  /** The stretch [u0, u1] of the corbel bands it rises through, if it does. */
  readonly cut: Pair | null;
  /** [u0, u1, depth] of floor it takes at the wall's foot, if any. */
  readonly foot: Triple | null;
}

export interface OpeningBuilt extends Built {
  /** Where things hang beside it, by side. */
  readonly mounts?: Readonly<Record<string, Triple>>;
  /** The aperture light passes: an outline in the wall's plane, between two depths. */
  readonly aperture?: { readonly outline: readonly Point[]; readonly wallZ: Pair };
}

export interface OpeningKind<O> {
  readonly defaults: O;
  reach(o: O & { readonly u: number }, H: number): Reach;
  /** The hole it cuts through the wall itself. */
  hole?(o: O & { readonly u: number }, wall: WallFace): readonly Point[];
  build(b: Builder, M: Materials, o: O & { readonly u: number }, room: { readonly wall: WallFace; readonly H: number; readonly T: number }): OpeningBuilt;
}
export type AnyOpening = OpeningKind<Record<string, unknown>>;
const define = <O extends object>(kind: OpeningKind<O>): AnyOpening => kind as unknown as AnyOpening;

export interface WindowShape {
  readonly cx: number;
  readonly cy: number;
  readonly hw: number;
  readonly hh: number;
  readonly cut: number;
}

/** An octagon, counter-clockwise, in the wall plane; `grow` offsets it outward (the rings of an embrasure). */
export function windowOutline({ cx, cy, hw: halfWidth, hh: halfHeight, cut: corner }: WindowShape, grow = 0): Point[] {
  const hw = halfWidth + grow, hh = halfHeight + grow, cut = corner + grow * (2 - Math.SQRT2); // a 45° edge offset by d moves its corners d(2 − √2)
  return [
    [cx - hw + cut, cy - hh], [cx + hw - cut, cy - hh], [cx + hw, cy - hh + cut], [cx + hw, cy + hh - cut],
    [cx + hw - cut, cy + hh], [cx - hw + cut, cy + hh], [cx - hw, cy + hh - cut], [cx - hw, cy - hh + cut],
  ];
}

const solid = (b: Builder, mat: THREE.Material, geo: THREE.BufferGeometry, [x, y, z]: Triple) => {
  geo.translate(x, y, z);
  return b.add(mat, geo, { uv: false });
};

export interface WindowOptions {
  cy: number;
  hw: number;
  hh: number;
  cut: number;
  rings: number;
  step: number;
  inset: number;
  bench: boolean;
  sill: boolean;
  pilasters: boolean;
}

export const OPENINGS: Readonly<Record<string, AnyOpening>> = {
  /**
   * A deep octagonal window: an embrasure of concentric rings stepping back into the wall, framed by eight
   * angled stones, with a stone bench below and a pilaster either side. Moonlight comes through one of these.
   */
  window: define<WindowOptions>({
    defaults: { cy: 2.0, hw: 1.15, hh: 1.2, cut: 0.48, rings: 2, step: 0.2, inset: 0.44, bench: true, sill: true, pilasters: true },
    reach(o, H) {
      const half = o.hw + o.rings * o.step + FRAME_W + 0.04;
      const span: Pair = [o.u - half, o.u + half];
      return {
        skip: [[span[0], span[1], 0, H]],
        cut: o.pilasters ? [span[0] - 0.46, span[1] + 0.46] : span,
        foot: [span[0] - (o.pilasters ? 0.45 : 0), span[1] + (o.pilasters ? 0.45 : 0), o.bench ? 0.5 : 0.34],
      };
    },
    /** The hole it cuts through the wall itself (the outermost ring). */
    hole: (o, wall) => windowOutline({ ...o, cx: wall.a + o.u }, o.rings * o.step),
    build(b, M, o, { wall, H, T }) {
      const c = wall.c, W = { ...o, cx: wall.a + o.u };
      const rings = Array.from({ length: W.rings + 1 }, (_, i) => windowOutline(W, i * W.step)); // [inner … outer]
      const outer = rings[W.rings] as Point[], inner = rings[0] as Point[];
      const corner = (i: number) => outer[i % 8] as Point;
      // the opening at the wall face is the outermost ring; bands step in toward the innermost opening,
      // which runs on through the rest of the wall
      const stepIn = W.inset / W.rings;
      for (let i = W.rings; i > 0; i--) {
        const front = c - stepIn * (W.rings - i + 1);
        b.ring(M.hewn, rings[i] as Point[], rings[i - 1] as Point[], front, front - (c - T));
      }
      // eight angled frame stones round the outer ring
      for (let i = 0; i < 8; i++) {
        const [ax, ay] = corner(i), [bx, by] = corner(i + 1);
        const len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
        const nx = (by - ay) / len, ny = -(bx - ax) / len; // outward normal of a CCW outline is (dy, −dx)
        b.block(M.hewn, [len + FRAME_W * 0.83, FRAME_W, 0.4], [(ax + bx) / 2 + (nx * FRAME_W) / 2, (ay + by) / 2 + (ny * FRAME_W) / 2, c + 0.12], { rz: ang, round: 0.05 });
      }
      // the bench: flush with the outer ring's bottom step, running the width of the frame
      if (W.bench) {
        const top = corner(0)[1];
        b.block(M.hewn, [corner(1)[0] - corner(0)[0] + 2 * FRAME_W + 0.4, top, 0.5], [W.cx, top / 2, c + 0.22], { round: 0.04 });
      }
      // a cup and a bowl left on the deep inner sill
      const sillY = W.cy - W.hh;
      if (W.sill) {
        solid(b, M.clay, new THREE.CylinderGeometry(0.045, 0.04, 0.11, 14), [W.cx - 0.55, sillY + 0.055, c - W.inset - 0.2]);
        solid(b, M.clay, new THREE.CylinderGeometry(0.13, 0.07, 0.06, 18), [W.cx - 0.2, sillY + 0.03, c - W.inset - 0.3]);
      }
      const span: Pair = [corner(6)[0] - FRAME_W - 0.04, corner(3)[0] + FRAME_W + 0.04];
      if (W.pilasters) for (const x of [span[0] - 0.24, span[1] + 0.24]) b.pilaster(M.hewn, [0.42, 0.34], [x, c + 0.17], 0, H, 4);
      return {
        anchors: { centre: [W.cx, W.cy, c - T / 2], sill: [W.cx, sillY, c - W.inset] },
        // where things hang beside it: the faces of its pilasters
        mounts: { left: [span[0] - 0.24, 0, c + 0.34], right: [span[1] + 0.24, 0, c + 0.34] },
        // the aperture light passes: the innermost opening, between these two depths
        aperture: { outline: inner, wallZ: [c - W.inset, c - T] },
      };
    },
  }),

  /** A breast standing out of the wall, a heavy hood with its lower edge cut away at 45°, a sooty box, logs. */
  fireplace: define<{ width: number; height: number; hearth: number; depth: number }>({
    defaults: { width: 1.15, height: 0.95, hearth: 0.32, depth: 0.75 },
    reach(o, H) {
      const half = o.width / 2 + 0.725;
      return { skip: [[o.u - half, o.u + half, 0, H]], cut: [o.u - half, o.u + half], foot: [o.u - half, o.u + half, 1.2] };
    },
    build(b, M, o, { wall, H }) {
      const x = wall.a + o.u, c = wall.c;
      const { width: ow, height: oh, hearth, depth } = o;
      const at = (dx: number, y: number, dz: number): Triple => [x + dx, y, c + dz];
      b.block(M.hewn, [ow + 1.35, hearth, 1.2], at(0, hearth / 2, 0.6), { round: 0.04 }); // hearth slab
      for (const s of [-1, 1]) b.block(M.hewn, [0.5, oh, depth], at(s * (ow / 2 + 0.25), hearth + oh / 2, depth / 2), { round: 0.05 }); // jambs
      b.block(M.hewn, [ow + 1.2, 0.36, depth + 0.15], at(0, hearth + oh + 0.18, (depth + 0.15) / 2), { round: 0.05 }); // lintel / mantel
      const hoodY = hearth + oh + 0.36, hoodD = 1.05, hoodH = 0.8;
      b.block(M.hewn, [ow + 1.0, hoodH, hoodD], at(0, hoodY + hoodH / 2 + 0.06, hoodD / 2), { round: 0.03 });
      b.block(M.hewn, [ow + 0.96, 0.3, 0.3], at(0, hoodY + 0.1, hoodD - 0.02), { rx: Math.PI / 4, round: 0.02 });
      b.block(M.hewn, [ow + 0.6, H - (hearth + oh + 1.2), 0.55], at(0, (H + hearth + oh + 1.2) / 2, 0.275), { round: 0.03 }); // chimney, stepping back above the hood
      // inside the box: soot
      b.block(M.soot, [ow, oh, 0.08], at(0, hearth + oh / 2, 0.04), { round: 0.01 });
      for (const s of [-1, 1]) b.block(M.soot, [0.06, oh, depth], at(s * (ow / 2 - 0.03), hearth + oh / 2, depth / 2), { round: 0.01 });
      b.block(M.soot, [ow, 0.06, depth], at(0, hearth + oh - 0.03, depth / 2), { round: 0.01 });
      // logs and embers
      for (let i = 0; i < 3; i++) {
        const g = new THREE.CylinderGeometry(0.06, 0.07, 0.75, 9);
        g.rotateZ(-Math.PI / 2);
        g.rotateY(-(i - 1) * 0.35);
        solid(b, i === 1 ? M.ember : M.log, g, at((i - 1) * 0.1, hearth + 0.07 + (i === 1 ? 0.07 : 0), 0.38 - (i - 1) * 0.06));
      }
      const bed = new THREE.CircleGeometry(0.32, 20);
      bed.rotateX(-Math.PI / 2);
      solid(b, M.ember, bed, at(0, hearth + 0.005, 0.38));
      return {
        anchors: { heart: at(0, hearth + 0.3, 0.45) },
        emitters: [
          {
            kind: "fire",
            at: at(0, hearth + 0.45, 0.9),
            flame: { at: at(0, hearth + 0.06, 0.4), count: 4, width: 0.42, height: 0.62 },
            // what glossy things see of it: a bright plane in the mouth of the box
            mirror: { at: at(0, hearth + 0.3, 0.05), size: [ow - 0.05, oh - 0.05] },
          },
        ],
      };
    },
  }),

  /** A plank door under a stone lintel. */
  door: define<{ width: number }>({
    defaults: { width: 1.2 },
    reach: (o) => ({ skip: [[o.u - o.width / 2 - 0.25, o.u + o.width / 2 + 0.25, 0, 2.62]], cut: null, foot: [o.u - o.width / 2 - 0.25, o.u + o.width / 2 + 0.25, 0.9] }),
    build(b, M, o, { wall }) {
      const x = wall.a + o.u, c = wall.c, n = Math.round(o.width / 0.24), pw = o.width / n;
      for (let i = 0; i < n; i++) b.block(M.wood, [pw, 2.2, 0.08], [x + (i - (n - 1) / 2) * pw, 1.1, c + 0.04], { round: 0.015, skew: 0.004 });
      for (const y of [0.45, 1.75]) b.block(M.iron, [o.width, 0.06, 0.03], [x, y, c + 0.1], { round: 0.01, skew: 0 });
      b.block(M.hewn, [o.width + 0.4, 0.36, 0.3], [x, 2.38, c + 0.12], { round: 0.05 });
      return { anchors: { centre: [x, 1.1, c] } };
    },
  }),

  /** A slot left bare between the slabs. */
  niche: define<{ width: number; y: Pair }>({
    defaults: { width: 0.24, y: [1.55, 2.8] },
    reach: (o) => ({ skip: [[o.u - o.width / 2, o.u + o.width / 2, o.y[0], o.y[1]]], cut: null, foot: null }),
    build: (_b, _M, o, { wall }) => ({ anchors: { centre: [wall.a + o.u, (o.y[0] + o.y[1]) / 2, wall.c] } }),
  }),
};
