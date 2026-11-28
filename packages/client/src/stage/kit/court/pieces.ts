import * as THREE from "three";
import type { Builder, Point } from "../builder.ts";
import type { Built } from "../emitters.ts";
import type { Materials } from "../materials.ts";

/* ------------------------------------------------------------------ *
 * Court pieces: the catalogue an open-air layout picks from.
 *
 * A piece is written once, in its own frame, and the court places it:
 * origin on the ground under its middle, +y up, +z toward the audience.
 * So a slab's front face looks at the audience until the layout turns
 * it (`rot`).
 *
 * build(b, M, o) adds to the Builder and returns, in the piece's frame:
 *   anchors   named points others refer to
 *   emitters  what gives light: { kind, at, flame? }
 *   surface   { y, at: [x, z] } its top, where other pieces and props can stand
 *   levels    [y…] every height it offers to stand on, lowest first (a dais's tiers)
 *   face      { z } its front face, where props can hang
 * `foot`: the rectangle [x0, x1, z0, z1] it takes on the ground, for the
 * layout check. `solid`: it may not overlap another solid piece (the
 * big slabs lean into each other on purpose, so they are not solid).
 *
 * Three families:
 *   ground    dais (stacked many-sided tiers), steps (an arc of treads round it)
 *   standing  pier, buttress, frame: flat slabs of stone, each one outline
 *             pushed back to a depth. A pier is a rectangle, a buttress
 *             leans (and may hold a niche), a frame is a beam that bends.
 *   on top    block, brazier
 * ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
export type Rect = readonly [number, number, number, number];

/** Corner `i` of a many-sided ring: facet k runs from corner k to corner k + 1, and facet 0 faces the audience. */
const corner = (radius: number, sides: number, i: number): Point => {
  const a = ((i - 0.5) / sides) * TAU;
  return [Math.sin(a) * radius, Math.cos(a) * radius];
};
const polygon = (radius: number, sides: number): Point[] => Array.from({ length: sides }, (_, i) => corner(radius, sides, i));
/** The part of a ring between two radii over facets `from`..`to`. */
const sector = (r0: number, r1: number, sides: number, [from, to]: Point): Point[] => {
  const idx = Array.from({ length: to - from + 2 }, (_, k) => from + k);
  return [...idx.map((i) => corner(r1, sides, i)), ...idx.reverse().map((i) => corner(r0, sides, i))];
};

/** A slab of stone: an outline of [x, y] points standing upright, `depth` thick about z = 0, its edges worn. `holes` go right through. */
function slab(b: Builder, mat: THREE.Material, outline: readonly Point[], depth: number, { holes = [], bevel = 0.03 }: { holes?: readonly (readonly Point[])[]; bevel?: number } = {}): void {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  // the bevel is taken out of the outline, so the slab keeps the size it was given
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2 + bevel);
  b.add(mat, g, { tone: b.tone() });
}

/** The outline of a beam `width` wide that follows a path of [x, y] points, mitred where it bends. */
function beamOutline(path: readonly Point[], width: number): Point[] {
  const left: Point[] = [], right: Point[] = [], n = path.length;
  const at = (i: number) => path[i] as Point;
  const dir = (a: Point, c: Point): Point => {
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    return [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
  };
  for (let i = 0; i < n; i++) {
    const d0 = dir(at(Math.max(i - 1, 0)), at(Math.max(i, 1))), d1 = dir(at(Math.min(i, n - 2)), at(Math.min(i + 1, n - 1)));
    const n0: Point = [-d0[1], d0[0]], n1: Point = [-d1[1], d1[0]];
    const ml = Math.hypot(n0[0] + n1[0], n0[1] + n1[1]), m: Point = [(n0[0] + n1[0]) / ml, (n0[1] + n1[1]) / ml];
    const reach = width / 2 / Math.max(0.3, m[0] * n0[0] + m[1] * n0[1]);
    const p = at(i);
    left.push([p[0] + m[0] * reach, p[1] + m[1] * reach]);
    right.push([p[0] - m[0] * reach, p[1] - m[1] * reach]);
  }
  return [...left, ...right.reverse()];
}

/** One kind of piece: what a layout may set on it, the ground it takes, and how it is built. */
export interface PieceKind<O> {
  /** It may not overlap another solid piece. */
  readonly solid?: boolean;
  readonly defaults: O;
  foot(o: O): Rect | null;
  build(b: Builder, M: Materials, o: O): Built;
}
/** A piece kind as the registry holds it: its options are checked where it is defined. */
export type AnyPiece = PieceKind<Record<string, unknown>>;
const define = <O extends object>(kind: PieceKind<O>): AnyPiece => kind as unknown as AnyPiece;

interface Tier { readonly radius: number; readonly height: number }

export const PIECES: Readonly<Record<string, AnyPiece>> = {
  /**
   * The platform: many-sided tiers, one on another, widest first. `tiers`: [{ radius, height }], each height
   * its own rise. `sides`: how many flat faces (one always faces the audience).
   */
  dais: define<{ sides: number; tiers: readonly Tier[]; side: string; top: string }>({
    defaults: { sides: 16, tiers: [{ radius: 4.4, height: 0.3 }, { radius: 3.3, height: 0.3 }], side: "cobble", top: "cobble" },
    foot: (o) => {
      const r = Math.max(...o.tiers.map((t) => t.radius));
      return [-r, r, -r, r];
    },
    build(b, M, o) {
      let y = 0;
      const levels: number[] = [];
      for (const t of o.tiers) {
        b.prism(M.named(o.side), polygon(t.radius, o.sides), y, y + t.height, M.named(o.top));
        levels.push((y += t.height));
      }
      const top = o.tiers.at(-1) as Tier;
      // flat faces: what stands on it must keep inside the facets, not the corners
      return { anchors: { top: [0, y, 0] }, surface: { y, at: [0, 0], radius: top.radius * Math.cos(Math.PI / o.sides) }, levels };
    },
  }),

  /**
   * An arc of steps against a ring: `count` treads below a level `rise × (count + 1)` above them, the lowest
   * the widest. `radius` and `sides` are the ring's (a dais tier's), `facets`: [from, to] which of its faces
   * the steps run along (0 faces the audience, rising to the audience's right).
   */
  steps: define<{ sides: number; radius: number; facets: Point; count: number; rise: number; tread: number; side: string; top: string }>({
    defaults: { sides: 16, radius: 4.4, facets: [1, 3], count: 1, rise: 0.15, tread: 0.5, side: "cobble", top: "cobble" },
    foot: () => null,
    build(b, M, o) {
      for (let i = 0; i < o.count; i++) {
        b.prism(M.named(o.side), sector(o.radius - 0.02, o.radius + o.tread * (o.count - i), o.sides, o.facets), 0, o.rise * (i + 1), M.named(o.top));
      }
      return {};
    },
  }),

  /** A standing slab: a wall to hang something on, a tower's core, a rib beside it. */
  pier: define<{ width: number; height: number; depth: number; material: string }>({
    defaults: { width: 2, height: 8, depth: 1, material: "cobble" },
    foot: (o) => [-o.width / 2, o.width / 2, -o.depth / 2, o.depth / 2],
    build(b, M, o) {
      const w = o.width / 2;
      slab(b, M.named(o.material), [[-w, 0], [w, 0], [w, o.height], [-w, o.height]], o.depth);
      return { anchors: { top: [0, o.height, 0], centre: [0, o.height / 2, o.depth / 2] }, face: { z: o.depth / 2 } };
    },
  }),

  /**
   * A leaning slab: `low` at its outer end (flat for `shoulder`), rising to `high` at the end named by `lean`
   * ("left" or "right", as the audience sees it). `niche`: { at (x in the piece), base, width, height } a
   * recess whose head follows the slope: a place for a flame.
   */
  buttress: define<{ width: number; low: number; high: number; shoulder: number; depth: number; lean: "left" | "right"; niche: { at: number; base: number; width: number; height: number } | null; material: string; back: string }>({
    defaults: { width: 2.4, low: 2, high: 4.4, shoulder: 0.3, depth: 1, lean: "right", niche: null, material: "cobble", back: "soot" },
    foot: (o) => [-o.width / 2, o.width / 2, -o.depth / 2, o.depth / 2],
    build(b, M, o) {
      const w = o.width / 2, k = o.lean === "right" ? 1 : -1;
      const slope = ((o.high - o.low) / (o.width - o.shoulder)) * k; // as the audience sees it
      const outline = ([[-w, 0], [w, 0], [w, o.high], [-w + o.shoulder, o.low], [-w, o.low]] as const).map(([x, y]): Point => [x * k, y]);
      const holes: Point[][] = [];
      const anchors: Record<string, readonly [number, number, number]> = { top: [w * k, o.high, 0] };
      if (o.niche) {
        const { at, base, width, height } = o.niche, h = width / 2;
        holes.push([[at - h, base], [at + h, base], [at + h, base + height + slope * h], [at - h, base + height - slope * h]]);
        // the dark at the back of the recess
        const tall = height + Math.abs(slope) * h;
        b.block(M.named(o.back), [width + 0.12, tall + 0.12, 0.1], [at, base + tall / 2, -o.depth / 2 + 0.05], { skew: 0, round: 0.01 });
        anchors.niche = [at, base, o.depth / 2];
      }
      slab(b, M.named(o.material), outline, o.depth, { holes });
      return { anchors, face: { z: o.depth / 2 } };
    },
  }),

  /** A beam that bends: `path` is [x, y] points in the slab's plane (a post, then a brace leaning away, then on up), `width` across. */
  frame: define<{ path: readonly Point[]; width: number; depth: number; material: string }>({
    defaults: { path: [[0, 0], [0, 5], [1.5, 6.5], [1.5, 10]], width: 0.8, depth: 0.8, material: "cobble" },
    foot: (o) => {
      const base = o.path.filter((p) => p[1] < 0.5);
      if (!base.length) return null;
      const xs = base.map((p) => p[0]);
      return [Math.min(...xs) - o.width / 2, Math.max(...xs) + o.width / 2, -o.depth / 2, o.depth / 2];
    },
    build(b, M, o) {
      slab(b, M.named(o.material), beamOutline(o.path, o.width), o.depth);
      const end = o.path.at(-1) as Point;
      return { anchors: { top: [end[0], end[1], 0] }, face: { z: o.depth / 2 } };
    },
  }),

  /** A squared block: a plinth, a pylon's foot. */
  block: define<{ width: number; height: number; depth: number | null; material: string }>({
    solid: true,
    defaults: { width: 0.6, height: 0.8, depth: null, material: "cobble" },
    foot: (o) => {
      const d = (o.depth ?? o.width) / 2;
      return [-o.width / 2, o.width / 2, -d, d];
    },
    build(b, M, o) {
      b.block(M.named(o.material), [o.width, o.height, o.depth ?? o.width], [0, o.height / 2, 0], { round: 0.025 });
      return { anchors: { top: [0, o.height, 0] }, surface: { y: o.height, at: [0, 0] } };
    },
  }),

  /** A block with an iron dish of coals on it, burning. `flame`: [width, height] of its tongues. */
  brazier: define<{ width: number; height: number; material: string; flames: number; flame: Point }>({
    solid: true,
    defaults: { width: 0.5, height: 0.75, material: "cobble", flames: 1, flame: [0.26, 0.55] },
    foot: (o) => [-o.width / 2, o.width / 2, -o.width / 2, o.width / 2],
    build(b, M, o) {
      const h = o.height, r = o.width * 0.36;
      b.block(M.named(o.material), [o.width, h, o.width], [0, h / 2, 0], { round: 0.025 });
      const dish = new THREE.CylinderGeometry(r, r * 0.6, 0.08, 10);
      dish.translate(0, h + 0.04, 0);
      b.add(M.iron, dish, { uv: false });
      const coals = new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.02, 10);
      coals.translate(0, h + 0.08, 0);
      b.add(M.ember, coals, { uv: false });
      return {
        anchors: { top: [0, h, 0], flame: [0, h + 0.35, 0] },
        emitters: [{ kind: "fire", at: [0, h + 0.45, 0], flame: { at: [0, h + 0.07, 0], count: o.flames, width: o.flame[0], height: o.flame[1] } }],
      };
    },
  }),
};
