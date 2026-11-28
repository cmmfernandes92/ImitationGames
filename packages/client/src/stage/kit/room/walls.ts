import * as THREE from "three";
import type { Builder, Triple } from "../builder.ts";
import type { Materials } from "../materials.ts";
import { range } from "../rng.ts";
import { OPENINGS, type OpeningBuilt, type Panel, type Reach } from "./openings.ts";

/* ------------------------------------------------------------------ *
 * The shell of a house: one rectangular stone room.
 *
 * Medieval-brutalist: walls clad in tall slabs standing proud by
 * different depths, polygonal ribs (post, 45° haunch, beam) with corbel
 * bands stepping out under the ceiling, a flagstone floor.
 *
 * Every wall is built in the same frame (see openings.ts), so the code
 * that builds the window wall builds any wall: a wall is a rotation
 * about the vertical through the world origin, and in its own frame it
 * always runs from x = a to x = b at depth z = c, the room in front.
 * ------------------------------------------------------------------ */

type Pair = readonly [number, number];
export type WallName = "back" | "right" | "front" | "left";
export const WALL_NAMES: readonly WallName[] = ["back", "right", "front", "left"];
/** Which walls the rib posts stand against, and where along each (in its frame) a rib at `p` lands: ±p. */
export const RIB_POSTS: Readonly<Record<"x" | "z", Partial<Record<WallName, number>>>> = { x: { left: -1, right: 1 }, z: { back: 1, front: -1 } };

export interface Shell {
  /** [from, to] the room on the floor, in world metres. */
  readonly x: Pair;
  readonly z: Pair;
  readonly height: number;
  /** The walls' thickness. */
  readonly wall: number;
  /** Where the portal frames stand across the room. */
  readonly ribs: readonly number[];
  readonly purlins: readonly number[];
  /** "x": the frames span x; "z": a quarter turn. */
  readonly ribAxis: "x" | "z";
  /** Which walls carry corbel bands. */
  readonly corbels: readonly WallName[];
  readonly cladding: Partial<Record<WallName, { readonly depth?: Pair; readonly deep?: number }>>;
}

export interface Wall {
  readonly name: WallName;
  readonly angle: number;
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly length: number;
  readonly matrix: THREE.Matrix4;
  readonly inverse: THREE.Matrix4;
  /** Into the room. */
  readonly normal: THREE.Vector3;
  /** Left to right, seen from inside. */
  readonly along: THREE.Vector3;
  /** A point in this wall's frame → world. */
  world(p: Triple): THREE.Vector3;
  /** World → this wall's frame. */
  local(v: THREE.Vector3): THREE.Vector3;
  /** The frame of something standing against the wall at `u`, `out` metres off its face: +x along, +z into the room. */
  frame(u: number, out?: number): THREE.Matrix4;
}
export type Walls = Readonly<Record<WallName, Wall>>;

/** The four walls of a room: frames and the helpers to place things against them. */
export function makeWalls({ x: [x0, x1], z: [z0, z1] }: Pick<Shell, "x" | "z">): Walls {
  const spec: Record<WallName, readonly [number, number, number, number]> = {
    back: [0, x0, x1, z0], // the −z wall, seen from inside: +x to the right
    right: [-Math.PI / 2, z0, z1, -x1],
    front: [Math.PI, -x1, -x0, -z1],
    left: [Math.PI / 2, -z1, -z0, x0],
  };
  const make = (name: WallName): Wall => {
    const [angle, a, b, c] = spec[name];
    const matrix = new THREE.Matrix4().makeRotationY(angle);
    const inverse = matrix.clone().invert();
    return {
      name, angle, a, b, c, length: b - a, matrix, inverse,
      normal: new THREE.Vector3(0, 0, 1).applyMatrix4(matrix),
      along: new THREE.Vector3(1, 0, 0).applyMatrix4(matrix),
      world: (p) => new THREE.Vector3(...p).applyMatrix4(matrix),
      local: (v) => v.clone().applyMatrix4(inverse),
      frame: (u, out = 0) => matrix.clone().multiply(new THREE.Matrix4().makeTranslation(a + u, 0, c + out)),
    };
  };
  return { back: make("back"), right: make("right"), front: make("front"), left: make("left") };
}

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Take the `cuts` ([from, to]) out of the run [from, to]; keep what is left that is at least `min` long. */
function runsBetween(run: Pair, cuts: readonly Pair[], min: number): Pair[] {
  let runs: Pair[] = [run];
  for (const [c0, c1] of cuts) runs = runs.flatMap(([r0, r1]): Pair[] => (c1 <= r0 || c0 >= r1 ? [[r0, r1]] : [[r0, Math.min(r1, c0)], [Math.max(r0, c1), r1]]));
  return runs.filter(([r0, r1]) => r1 - r0 >= min);
}

/** An opening as the shell needs it: resolved (defaults applied, `reach` worked out). */
export interface ShellOpening {
  readonly id: string;
  readonly type: string;
  readonly wall: WallName;
  readonly u: number;
  readonly reach: Reach;
}

/**
 * Floor, ceiling, the four walls round their openings, cladding, pilasters, ribs, purlins, corbels.
 * `bare`: more panels the cladding leaves bare, by wall (behind what hangs there). Returns what each opening built, by id.
 */
export function buildShell(b: Builder, M: Materials, { shell, seed }: { readonly shell: Shell; readonly seed: number }, walls: Walls, openings: readonly ShellOpening[], bare: Partial<Record<WallName, readonly Panel[]>> = {}): Record<string, OpeningBuilt> {
  const { x: [x0, x1], z: [z0, z1], height: H, wall: T } = shell;
  const built: Record<string, OpeningBuilt> = {};
  const options = (o: ShellOpening) => o as unknown as Record<string, unknown> & { readonly u: number };

  // floor: flagstones laid in staggered courses over a dark bed; each one a little proud, a little tilted,
  // so the wet sheen breaks up flag by flag
  b.scope(`${seed}:floor`, null, () => {
    const r = b.r;
    b.block(M.grout, [x1 - x0 + 2 * T, 0.3, z1 - z0 + 2 * T], [(x0 + x1) / 2, -0.17, (z0 + z1) / 2], { round: 0.01, skew: 0 });
    for (let z = z0; z < z1 - 0.05; ) {
      let d = range(r, 0.6, 1.15);
      if (z1 - z - d < 0.4) d = z1 - z;
      for (let x = x0 - range(r, 0, 0.6); x < x1 - 0.05; ) {
        let w = range(r, 0.7, 1.45);
        if (x1 - x - w < 0.4) w = x1 - x;
        const xa = Math.max(x, x0), xb = Math.min(x + w, x1);
        b.block(M.floor, [xb - xa - 0.025, 0.1, d - 0.025], [(xa + xb) / 2, -0.05 + range(r, -0.004, 0.006), z + d / 2], { round: 0.012, skew: 0.008 });
        x += w;
      }
      z += d;
    }
    b.block(M.beam, [x1 - x0 + 2 * T, 0.3, z1 - z0 + 2 * T], [(x0 + x1) / 2, H + 0.15, (z0 + z1) / 2], { round: 0.01, skew: 0 });
  });

  for (const name of WALL_NAMES) {
    const wall = walls[name];
    const mine = openings.filter((o) => o.wall === name);
    b.scope(`${seed}:wall:${name}`, wall.matrix, () => {
      // the wall itself, seen only in the seams between the slabs and through its openings
      const s = new THREE.Shape();
      s.moveTo(wall.a - T, -0.3);
      s.lineTo(wall.b + T, -0.3);
      s.lineTo(wall.b + T, H + 0.3);
      s.lineTo(wall.a - T, H + 0.3);
      s.closePath();
      for (const o of mine) {
        const hole = OPENINGS[o.type]?.hole?.(options(o), wall);
        if (hole) s.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
      }
      const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false });
      g.translate(0, 0, wall.c - T);
      b.add(M.wall, g, { tone: [0.85, 0.85, 0.85] });

      // slab cladding, around the openings
      b.clad(M.slab, {
        origin: V3(wall.a, 0, wall.c), along: V3(1, 0, 0), normal: V3(0, 0, 1), length: wall.length, height: H,
        skip: [...mine.flatMap((o) => o.reach.skip), ...(bare[name] ?? [])],
        ...shell.cladding[name],
      });

      // corbel bands: two courses stepping out under the ceiling, between whatever rises through them
      if (shell.corbels.includes(name)) {
        const cuts: Pair[] = mine.flatMap((o): Pair[] => (o.reach.cut ? [[wall.a + o.reach.cut[0], wall.a + o.reach.cut[1]]] : []));
        const posts = RIB_POSTS[shell.ribAxis][name];
        if (posts !== undefined) for (const p of shell.ribs) cuts.push([posts * p - 0.34, posts * p + 0.34]);
        for (const [xa, xb] of runsBetween([wall.a + 0.62, wall.b - 0.62], cuts, 0.5)) {
          b.block(M.beam, [xb - xa, 0.2, 0.34], [(xa + xb) / 2, H - 1.02, wall.c + 0.17], { round: 0.03 });
          b.block(M.beam, [xb - xa, 0.46, 0.52], [(xa + xb) / 2, H - 0.69, wall.c + 0.26], { round: 0.04 });
        }
      }
    });
    // each opening draws from its own stream: changing one never reshuffles another
    for (const o of mine) {
      const kind = OPENINGS[o.type];
      if (kind) built[o.id] = b.scope(`${seed}:${o.id}`, wall.matrix, () => kind.build(b, M, options(o), { wall, H, T }));
    }
  }

  // pilasters in the four corners
  b.scope(`${seed}:corners`, null, () => {
    for (const x of [x0 + 0.3, x1 - 0.3]) for (const z of [z0 + 0.3, z1 - 0.3]) b.pilaster(M.hewn, [0.6, 0.6], [x, z], 0, H, 5);
  });

  // ribs: polygonal portal frames across the room — post, 45° haunch, beam, a stepped soffit.
  // They span x at each z of shell.ribs; with ribAxis "z" the same frames are built a quarter turn round.
  const turned = shell.ribAxis === "z";
  const [a0, a1, c0, c1] = turned ? [-z1, -z0, x0, x1] : [x0, x1, z0, z1];
  b.scope(`${seed}:ribs`, turned ? walls.left.matrix : null, () => {
    const r = b.r;
    for (const z of shell.ribs) {
      const zj = z + range(r, -0.04, 0.04);
      for (const side of [-1, 1]) {
        const wx = side < 0 ? a0 : a1;
        b.pilaster(M.beam, [0.62, 0.56], [wx - side * 0.31, zj], 0, H - 0.95, 4);
        // the haunch climbs from the post into the beam at 45°
        b.block(M.beam, [1.25, 0.44, 0.52], [wx - side * 0.82, H - 0.72, zj], { rz: (-side * Math.PI) / 4, round: 0.025 });
      }
      b.block(M.beam, [a1 - a0, 0.46, 0.56], [(a0 + a1) / 2, H - 0.23, zj], { round: 0.025 });
      b.block(M.beam, [a1 - a0 - 2.5, 0.12, 0.32], [(a0 + a1) / 2, H - 0.52, zj], { round: 0.03 }); // the soffit, a step under the beam
    }
    // purlins running the length of the room, over the ribs: the ceiling falls into deep coffers
    for (const p of shell.purlins) b.block(M.beam, [0.42, 0.34, c1 - c0], [turned ? -p : p, H - 0.17, (c0 + c1) / 2], { round: 0.05 });
  });

  return built;
}
