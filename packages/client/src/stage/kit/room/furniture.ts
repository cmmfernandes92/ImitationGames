import * as THREE from "three";
import type { Builder, Triple } from "../builder.ts";
import type { Built, EmitterSpec } from "../emitters.ts";
import type { Materials } from "../materials.ts";
import { range } from "../rng.ts";

/* ------------------------------------------------------------------ *
 * Furniture: the catalogue a layout picks from.
 *
 * A piece is written once, in its own frame, and the house places it:
 *
 *   against a wall   origin on the floor at the wall face, +x along the
 *                    wall (left to right as you face it), +z into the room
 *   free-standing    origin on the floor under its centre
 *
 * build(b, M, o) adds to the Builder (so the whole room stays a dozen
 * draw calls) and returns, all in the piece's frame:
 *   anchors   named points others refer to
 *   emitters  what gives light: { kind, at, flame? } — the house makes
 *             the lights, flames and glows from these
 *   surface   { y, at: [x, z], half: [x, z] } where props can stand
 * `foot`: the rectangle [x0, x1, z0, z1] it takes on the floor, in its
 * own frame, for the layout check (null: it hangs). `defaults` are the options a layout may override.
 *
 * Small props are the little things of stone and clay that stand on a
 * surface and are built into the room's own meshes.
 * ------------------------------------------------------------------ */

type Rect = readonly [number, number, number, number];

/** Any geometry, merged as it is (its own UVs, no tone) at a point of the piece's frame. */
const solid = (b: Builder, mat: THREE.Material, geo: THREE.BufferGeometry, [x, y, z]: Triple) => {
  geo.translate(x, y, z);
  return b.add(mat, geo, { uv: false });
};
const cyl = (rt: number, rb: number, h: number, n = 14) => new THREE.CylinderGeometry(rt, rb, h, n);

/** A candle burnt low in a clay dish; `y` is what it stands on. → its emitter. */
function candle(b: Builder, M: Materials, [x, y, z]: Triple, { height = 0.105 }: { height?: number } = {}): EmitterSpec {
  solid(b, M.clay, cyl(0.07, 0.05, 0.02), [x, y + 0.01, z]);
  solid(b, M.wax, cyl(0.025, 0.028, height, 12), [x, y + 0.02 + height / 2, z]);
  const tip: Triple = [x, y + 0.02 + height, z];
  return { kind: "candle", at: [x, tip[1] + 0.08, z + 0.12], flame: { at: tip, count: 1, width: 0.05, height: 0.085 } };
}

/** Builds a small prop at `at` (a point of the piece's frame, on its surface). It may give light. */
export type SmallProp = (b: Builder, M: Materials, o: Readonly<Record<string, unknown>>, at: Triple) => { emitters?: readonly EmitterSpec[] } | void;

const count = (o: Readonly<Record<string, unknown>>, fallback: number) => (typeof o.count === "number" ? o.count : fallback);

export const SMALL_PROPS: Readonly<Record<string, SmallProp>> = {
  /** Two old books stacked. */
  books(b, M, _o, [x, y, z]) {
    b.box(M.books[0] as THREE.Material, [0.3, 0.06, 0.22], [x, y + 0.03, z], { ry: 0.4 });
    b.box(M.books[3] as THREE.Material, [0.26, 0.05, 0.19], [x + 0.01, y + 0.085, z - 0.01], { ry: 0.15 });
  },
  /** A row of clay jars, no two alike. `count`. */
  jars(b, M, o, [x, y, z]) {
    const r = b.r, n = count(o, 3);
    let dx = -((n - 1) * 0.19) / 2;
    for (let i = 0; i < n; i++) {
      const rad = range(r, 0.055, 0.085), h = range(r, 0.14, 0.26);
      solid(b, M.clay, cyl(rad * 0.9, rad, h), [x + dx, y + h / 2, z + range(r, -0.03, 0.03)]);
      solid(b, M.clay, cyl(rad * 0.62, rad * 0.9, 0.03), [x + dx, y + h + 0.015, z]);
      dx += 0.19;
    }
  },
  /** Dark glass bottles with thin necks. `count`. */
  bottles(b, M, o, [x, y, z]) {
    const r = b.r, n = count(o, 4);
    let dx = -((n - 1) * 0.12) / 2;
    for (let i = 0; i < n; i++) {
      const rad = range(r, 0.035, 0.05), h = range(r, 0.12, 0.2), dz = range(r, -0.04, 0.04);
      solid(b, M.glass, cyl(rad, rad, h, 12), [x + dx, y + h / 2, z + dz]);
      solid(b, M.glass, cyl(rad * 0.35, rad * 0.8, 0.05, 12), [x + dx, y + h + 0.025, z + dz]);
      solid(b, M.glass, cyl(rad * 0.35, rad * 0.35, 0.07, 10), [x + dx, y + h + 0.085, z + dz]);
      dx += 0.12;
    }
  },
  cup: (b, M, _o, [x, y, z]) => {
    solid(b, M.clay, cyl(0.045, 0.04, 0.11), [x, y + 0.055, z]);
  },
  bowl: (b, M, _o, [x, y, z]) => {
    solid(b, M.clay, cyl(0.13, 0.07, 0.06, 18), [x, y + 0.03, z]);
  },
  /** A plain stone mortar and its pestle. */
  mortar(b, M, _o, [x, y, z]) {
    solid(b, M.hewn, cyl(0.1, 0.075, 0.11, 10), [x, y + 0.055, z]);
    const pestle = cyl(0.016, 0.026, 0.2, 8);
    pestle.rotateZ(0.5);
    solid(b, M.hewn, pestle, [x + 0.03, y + 0.16, z]);
  },
  /** → an emitter, so the house lights it. */
  candle: (b, M, o, at) => ({ emitters: [candle(b, M, at, typeof o.height === "number" ? { height: o.height } : {})] }),
};

export interface FurnitureKind<O> {
  readonly defaults: O;
  /** The floor it takes, in its own frame (null: it hangs). */
  foot(o: O): Rect | null;
  build(b: Builder, M: Materials, o: O): Built;
}
export type AnyFurniture = FurnitureKind<Record<string, unknown>>;
const define = <O extends object>(kind: FurnitureKind<O>): AnyFurniture => kind as unknown as AnyFurniture;

export const FURNITURE: Readonly<Record<string, AnyFurniture>> = {
  /** A low stone bed: slab, mattress, blanket, pillow. `head`: which end the pillow is at; `stool`: a block at its foot. */
  bed: define<{ length: number; head: "left" | "right"; stool: boolean }>({
    defaults: { length: 2.3, head: "right", stool: true },
    foot: (o) => {
      const stool = o.stool ? 0.6 : 0, left = o.head === "left";
      return [-o.length / 2 - (left ? 0 : stool), o.length / 2 + (left ? stool : 0), 0, 1.25];
    },
    build(b, M, o) {
      const s = o.head === "left" ? -1 : 1, L = o.length;
      b.block(M.hewn, [L, 0.42, 1.1], [0, 0.21, 0.68], { round: 0.05 });
      if (o.stool) b.block(M.hewn, [0.5, 0.5, 0.5], [-s * (L / 2 + 0.3), 0.25, 0.93], { round: 0.05 });
      b.box(M.linen, [L - 0.15, 0.16, 1.0], [0, 0.5, 0.68]);
      b.box(M.blanket, [L * 0.65, 0.08, 1.08], [-s * L * 0.13, 0.6, 0.7], { rx: -0.03 });
      b.box(M.linen, [0.38, 0.12, 0.6], [s * (L / 2 - 0.33), 0.63, 0.68]);
      return { anchors: { pillow: [s * (L / 2 - 0.33), 0.7, 0.68] } };
    },
  }),

  /** A stone shelf on two brackets: books from one end to the middle, a jar, a candle at the other end. */
  shelf: define<{ y: number; length: number; books: boolean; jar: boolean; candle: boolean; flip: boolean }>({
    defaults: { y: 1.95, length: 1.2, books: true, jar: true, candle: true, flip: false },
    foot: () => null,
    build(b, M, o) {
      const r = b.r, s = o.flip ? -1 : 1, L = o.length, y = o.y;
      const book = (i: number) => M.books[i % M.books.length] as THREE.Material;
      b.block(M.hewn, [L, 0.07, 0.34], [0, y, 0.29], { round: 0.02 });
      for (const dx of [-1, 1]) b.block(M.hewn, [0.08, 0.22, 0.26], [dx * (L / 2 - 0.12), y - 0.14, 0.26], { round: 0.02 });
      if (o.books) {
        let x = L / 2 - 0.05;
        while (x > -0.02) {
          const t = range(r, 0.04, 0.08), h = range(r, 0.2, 0.3);
          b.box(book(Math.floor(r() * M.books.length)), [t, h, 0.22], [s * (x - t / 2), y + 0.035 + h / 2, 0.31], { rz: range(r, -0.04, 0.04) });
          x -= t + 0.006;
        }
        b.box(book(2), [0.06, 0.26, 0.22], [s * (x - 0.08), y + 0.16, 0.31], { rz: -s * 0.35 }); // one leaning on the rest
      }
      if (o.jar) solid(b, M.clay, cyl(0.07, 0.08, 0.2), [-s * L * 0.25, y + 0.135, 0.31]);
      const emitters = o.candle ? [candle(b, M, [-s * (L / 2 - 0.1), y + 0.035, 0.32])] : [];
      return { emitters, surface: { y: y + 0.035, at: [0, 0.29], half: [L / 2, 0.15] } };
    },
  }),

  /** A cloak hanging from a wooden peg. */
  peg: define<{ y: number }>({
    defaults: { y: 2.2 },
    foot: () => null,
    build(b, M, o) {
      const g = new THREE.PlaneGeometry(0.62, 1.15, 12, 18);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const v = 0.5 - y / 1.15; // 0 at the peg, 1 at the hem
        const pinch = 1 - 0.65 * (1 - v) ** 3; // gathered at the peg
        const fold = Math.sin(x * 26 + v * 2) * 0.035 * v + Math.sin(x * 11) * 0.02;
        p.setXYZ(i, x * pinch, y, fold + v * 0.06);
      }
      g.computeVertexNormals();
      solid(b, M.cloak, g, [0, o.y - 0.58, 0.18]);
      b.box(M.wood, [0.04, 0.04, 0.2], [0, o.y, 0.16]);
      return {};
    },
  }),

  /** An iron lantern on a bracket. Its origin is where the bracket meets the wall (or the pilaster it hangs on). */
  lantern: define<{ y: number }>({
    defaults: { y: 1.85 },
    foot: () => null,
    build(b, M, o) {
      const y = o.y, z = 0.18;
      const cage: readonly (readonly [Triple, Triple])[] = [
        [[0.18, 0.025, 0.18], [0, 0.21, 0]], [[0.16, 0.02, 0.16], [0, -0.2, 0]],
        ...([[-1, -1], [-1, 1], [1, -1], [1, 1]] as const).map(([a, c]): readonly [Triple, Triple] => [[0.018, 0.4, 0.018], [a * 0.07, 0, c * 0.07]]),
        [[0.03, 0.12, 0.03], [0, 0.28, 0]], [[0.025, 0.025, 0.26], [0, 0.33, -0.13]], // hanger, and the bracket back into the stone
      ];
      for (const [size, [px, py, pz]] of cage) b.box(M.iron, size, [px, y + py, z + pz]);
      solid(b, M.lanternGlass, cyl(0.035, 0.04, 0.26, 12), [0, y, z]);
      return { anchors: { glass: [0, y, z] }, emitters: [{ kind: "lantern", at: [0, y, z + 0.12] }] };
    },
  }),

  /** An octagonal slab on a squat block, echoing the window. Where the instrument stands. */
  table: define<{ top: number; radius: number }>({
    defaults: { top: 0.74, radius: 0.5 },
    foot: (o) => [-o.radius, o.radius, -o.radius, o.radius],
    build(b, M, o) {
      const top = o.top, k = o.radius / 0.5;
      const slab = new THREE.CylinderGeometry(o.radius, o.radius - 0.02, 0.12, 8);
      slab.rotateY(Math.PI / 8);
      slab.translate(0, top - 0.06, 0);
      b.add(M.hewn, slab);
      b.block(M.hewn, [0.38 * k, top - 0.2, 0.38 * k], [0, (top - 0.2) / 2 + 0.08, 0], { ry: Math.PI / 4, round: 0.05 });
      b.block(M.hewn, [0.66 * k, 0.12, 0.66 * k], [0, 0.06, 0], { ry: Math.PI / 4, round: 0.04 });
      b.block(M.hewn, [0.5 * k, 0.06, 0.5 * k], [0, top - 0.15, 0], { ry: Math.PI / 4, round: 0.03 });
      return { surface: { y: top, at: [0, 0], half: [o.radius * 0.8, o.radius * 0.8] } };
    },
  }),

  /** A long stone work slab on two blocks, against a wall. */
  bench: define<{ length: number; height: number; depth: number }>({
    defaults: { length: 1.9, height: 0.86, depth: 0.62 },
    foot: (o) => [-o.length / 2, o.length / 2, 0, o.depth + 0.06],
    build(b, M, o) {
      const { length: L, height: h, depth: D } = o, z = D / 2 + 0.05;
      b.block(M.hewn, [L, 0.13, D], [0, h - 0.065, z], { round: 0.035 });
      for (const s of [-1, 1]) b.block(M.hewn, [0.3, h - 0.13, D - 0.12], [s * (L / 2 - 0.32), (h - 0.13) / 2, z], { round: 0.04 });
      b.block(M.hewn, [L - 0.94, 0.14, 0.2], [0, 0.34, z + 0.05], { round: 0.03 }); // a stretcher between the blocks
      return { surface: { y: h, at: [0, z], half: [L / 2 - 0.1, D / 2 - 0.08] } };
    },
  }),

  /** A plank chest bound in iron. Stands free or against a wall. */
  chest: define<{ width: number }>({
    defaults: { width: 1.0 },
    foot: (o) => [-o.width / 2 - 0.03, o.width / 2 + 0.03, 0, 0.62],
    build(b, M, o) {
      const w = o.width, z = 0.33;
      for (const s of [-1, 1]) b.block(M.wood, [0.08, 0.06, 0.5], [s * (w / 2 - 0.1), 0.03, z], { round: 0.01, skew: 0 });
      b.block(M.wood, [w, 0.42, 0.5], [0, 0.27, z], { round: 0.02, skew: 0.004 });
      b.block(M.wood, [w + 0.04, 0.1, 0.54], [0, 0.53, z], { round: 0.03, skew: 0.004 });
      for (const s of [-1, 1]) b.box(M.iron, [0.05, 0.56, 0.56], [s * w * 0.3, 0.3, z], { round: 0.008 });
      b.box(M.iron, [0.09, 0.1, 0.03], [0, 0.44, z + 0.265], { round: 0.008 }); // the hasp
      return { surface: { y: 0.58, at: [0, z], half: [w / 2 - 0.08, 0.2] } };
    },
  }),

  /** An iron rod on two pegs, hung with bundles of drying herbs. `bundles`. */
  rack: define<{ y: number; length: number; bundles: number }>({
    defaults: { y: 2.15, length: 1.5, bundles: 7 },
    foot: () => null,
    build(b, M, o) {
      const r = b.r, { y, length: L, bundles: n } = o;
      const rod = cyl(0.012, 0.012, L, 6);
      rod.rotateZ(Math.PI / 2);
      solid(b, M.iron, rod, [0, y, 0.2]);
      for (const s of [-1, 1]) b.box(M.iron, [0.025, 0.025, 0.24], [s * (L / 2 - 0.06), y, 0.1], { round: 0.005 });
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + 0.16 + (i / Math.max(1, n - 1)) * (L - 0.32) + range(r, -0.03, 0.03);
        const cord = range(r, 0.05, 0.14), h = range(r, 0.24, 0.42), rad = range(r, 0.045, 0.08);
        solid(b, M.iron, cyl(0.004, 0.004, cord, 4), [x, y - cord / 2, 0.2]);
        // tied at the stems, flaring toward the leaves: a cone hanging point up
        const tuft = new THREE.ConeGeometry(rad, h, 7, 3);
        tuft.rotateY(r() * 6.28);
        tuft.rotateZ(range(r, -0.08, 0.08));
        solid(b, M.herb, tuft, [x, y - cord - h / 2, 0.2]);
      }
      return {};
    },
  }),

  /** A block to sit on. */
  stool: define<{ size: number }>({
    defaults: { size: 0.5 },
    foot: (o) => [-o.size / 2, o.size / 2, -o.size / 2, o.size / 2],
    build(b, M, o) {
      b.block(M.hewn, [o.size, o.size, o.size], [0, o.size / 2, 0], { round: 0.05 });
      return { surface: { y: o.size, at: [0, 0], half: [o.size / 2 - 0.08, o.size / 2 - 0.08] } };
    },
  }),

  /** A tall iron stand with a candle: a pool of light wherever one is wanted. */
  stand: define<{ height: number }>({
    defaults: { height: 1.25 },
    foot: () => [-0.18, 0.18, -0.18, 0.18],
    build(b, M, o) {
      const h = o.height;
      solid(b, M.iron, cyl(0.16, 0.18, 0.03, 8), [0, 0.015, 0]);
      solid(b, M.iron, cyl(0.014, 0.02, h, 6), [0, h / 2, 0]);
      solid(b, M.iron, cyl(0.1, 0.03, 0.03, 8), [0, h, 0]);
      return { emitters: [candle(b, M, [0, h + 0.012, 0], { height: 0.16 })] };
    },
  }),
};
