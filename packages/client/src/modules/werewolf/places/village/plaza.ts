import * as THREE from "three";
import { stoneMat, type Builder } from "../../../../stage/kit/builder.ts";
import { range, type Random } from "../../../../stage/kit/rng.ts";
import { hewnStone, weatheredStone } from "../../../../stage/kit/textures.ts";
import { local, type HouseMaterials, type Local, type Out } from "./houses.ts";

/* ------------------------------------------------------------------ *
 * The plaza: a round floor of big wet slabs in
 * courses, cut by two grooved rings, sunk three steps below the terrace
 * the houses stand on. The well in the middle, open to the sky (the
 * camera stands over it in the day discussion), lamp posts in pairs at
 * the mouth of each street. Four benches up on the terrace behind the
 * lamps, on the diagonals between the streets, facing the well; the
 * plaza floor is left clear for the circle of characters.
 *
 * +z is the main street (the default view looks up it, past the well,
 * to the mountain).
 * ------------------------------------------------------------------ */

export const PLAZA = {
  radius: 17,                // paved floor
  floor: 0.1,                // top of the slabs
  steps: { count: 3, rise: 0.3, tread: 0.7 },
  terrace: 46,               // outer edge of the raised ring the houses stand on
  bank: 48.5,                // where the bank meets the terrain
  grooves: [5.6, 11.4] as readonly [number, number], // the two rings cut in the floor
  well: 2.9,                 // radius of the well's base
  streets: [[0, 3.4], [Math.PI, 3.8], [1.85, 3.0], [-1.6, 3.0]] as readonly (readonly [number, number])[], // [angle, half width in metres]
  lamps: 15.6,               // radius of the lamp pairs
  benches: 20.6,             // radius of the bench ring, up on the terrace
};
const S = PLAZA.steps;
/** Height of the terrace, and where it starts. */
export const TERRACE = { y: PLAZA.floor + S.count * S.rise, from: PLAZA.radius + S.count * S.tread };

export const polar = (a: number, r: number, y = 0) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
export const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Frame on the ground at angle a, radius r, its +z turned toward the centre. */
export const frameAt = (a: number, r: number, y = 0, turn = 0) => new THREE.Matrix4().makeRotationY(a + Math.PI + turn).setPosition(polar(a, r, y));

export type GroundMaterials = ReturnType<typeof makeGroundMaterials>;
/** Everything the village is built of. */
export type VillageMaterials = HouseMaterials & GroundMaterials;

export function makeGroundMaterials() {
  return {
    // worn stone, low roughness: the floor is wet and holds the lamps
    pave:    stoneMat('pave', weatheredStone({ tint: [74, 73, 72], seed: 21, grain: 'h', contrast: 0.9, dust: 0.4, pits: 0.6 }), 1.6, { bump: 0.7, rough: 0.34, tone: true }),
    // big flags, laid in courses, rougher and drier than the plaza
    terrace: stoneMat('terrace', hewnStone({ rows: 4, tint: [66, 65, 63], seed: 27, spread: 7, gap: 5, pits: 0.6 }), 7, { bump: 1.2, rough: 0.8, tone: true }),
    grout:   new THREE.MeshStandardMaterial({ name: 'grout', color: 0x0c0c0d, roughness: 0.4, vertexColors: true }),
    water:   new THREE.MeshStandardMaterial({ name: 'water', color: 0x05070a, roughness: 0.05, metalness: 0.3 }),
  };
}

/** The floor, the steps, the terrace and its bank. */
function ground(k: Local, M: VillageMaterials, r: Random): void {
  const { radius, floor, grooves, well } = PLAZA;
  k.geo(M.grout, new THREE.CircleGeometry(radius + 0.2, 96).rotateX(-Math.PI / 2).translate(0, floor - 0.1, 0), [1, 1, 1]);
  // slabs in courses between the grooves; each sits a hair askew so the wet floor breaks up its reflections
  const bands = [[well + 0.1, grooves[0] - 0.16], [grooves[0] + 0.16, grooves[1] - 0.16], [grooves[1] + 0.16, radius]] as const;
  for (const [r0, r1] of bands) {
    const courses = Math.max(1, Math.round((r1 - r0) / 1.1)), depth = (r1 - r0) / courses;
    for (let c = 0; c < courses; c++) {
      const rc = r0 + (c + 0.5) * depth;
      const n = Math.max(6, Math.round((2 * Math.PI * rc) / range(r, 1.4, 1.9)));
      const off = r() * Math.PI;
      // each slab a true trapezoid, so the joints run even instead of opening into wedges at the outer edge
      const r0s = rc - depth / 2 + 0.03, r1s = rc + depth / 2 - 0.03, s = Math.sin(Math.PI / n);
      const slab = new THREE.ExtrudeGeometry(new THREE.Shape(([[-r0s * s + 0.03, r0s], [r0s * s - 0.03, r0s], [r1s * s - 0.03, r1s], [-r1s * s + 0.03, r1s]] as const)
        .map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.14, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2, k0 = range(r, 0.72, 1.08);
        // shape x → along the course, shape y → out from the centre, extrusion → down from the top
        const m = new THREE.Matrix4().set(Math.cos(a), Math.sin(a), 0, 0, 0, 0, -1, floor - 0.02 + range(r, -0.012, 0.012), -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 0, 1);
        k.geo(M.pave, slab.clone().applyMatrix4(m), [k0, k0, k0]);
      }
      slab.dispose();
    }
  }
  // the grooves: dark channels sunk below the slabs
  for (const g of grooves) k.geo(M.grout, new THREE.RingGeometry(g - 0.17, g + 0.17, 160).rotateX(-Math.PI / 2).translate(0, floor - 0.06, 0), [1, 1, 1]);

  // three steps up to the terrace, in long hewn blocks
  for (let i = 0; i < S.count; i++) {
    const rin = radius + i * S.tread, top = floor + (i + 1) * S.rise, deep = TERRACE.from - rin;
    const n = Math.round((2 * Math.PI * rin) / range(r, 2.2, 2.8)), off = r() * Math.PI;
    for (let j = 0; j < n; j++) {
      const a = off + (j / n) * Math.PI * 2, p = polar(a, rin + deep / 2);
      k.box(M.hewn, [(2 * Math.PI * rin) / n - 0.04, top + 0.3, deep], [p.x, (top - 0.3) / 2, p.z], { ry: a, round: 0.04 });
    }
  }
  // the terrace, and a bank down to the land outside
  k.geo(M.terrace, new THREE.RingGeometry(TERRACE.from - 0.05, PLAZA.terrace, 160, 8).rotateX(-Math.PI / 2).translate(0, TERRACE.y, 0), [0.9, 0.9, 0.9]);
  const prof = ([[PLAZA.terrace, TERRACE.y], [PLAZA.terrace + 0.5, TERRACE.y - 0.25], [PLAZA.terrace + 1.2, TERRACE.y - 0.9], [PLAZA.bank, -0.65]] as const)
    .map(([x, y]) => new THREE.Vector2(x, y));
  k.geo(M.dark, new THREE.LatheGeometry(prof, 160), [0.8, 0.8, 0.8]);
}

/** The well: a stepped round base, a drum of hewn blocks, dark water. Nothing over it: the camera's place. */
function well(k: Local, M: VillageMaterials, group: THREE.Group): void {
  const { floor } = PLAZA;
  k.geo(M.hewn, new THREE.CylinderGeometry(PLAZA.well, PLAZA.well + 0.1, 0.3, 40).translate(0, floor + 0.05, 0));
  k.geo(M.hewn, new THREE.CylinderGeometry(2.45, 2.5, 0.22, 40).translate(0, floor + 0.31, 0));
  const base = floor + 0.42, n = 14, rr = 1.85;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, p = polar(a, rr);
    k.box(M.hewn, [(2 * Math.PI * rr) / n - 0.05, 1.0, 0.5], [p.x, base + 0.5, p.z], { ry: a, round: 0.04 });
    const q = polar(a + Math.PI / n, rr + 0.02);
    k.box(M.dark, [(2 * Math.PI * rr) / n + 0.02, 0.22, 0.7], [q.x, base + 1.11, q.z], { ry: a + Math.PI / n, round: 0.04 });
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(rr - 0.25, 40), M.water);
  water.rotation.x = -Math.PI / 2;
  water.position.y = base + 0.55;
  water.name = 'well-water';
  group.add(water);
}

/** A lamp post standing at p (p.y is the ground): a square shaft on a block, a long glowing slot through it, a cap. */
function lamp(k: Local, M: VillageMaterials, p: THREE.Vector3): void {
  const y = p.y;
  k.box(M.hewn, [0.95, 0.6, 0.95], [p.x, y + 0.3, p.z], { round: 0.04 });
  k.box(M.wall, [0.56, 3.5, 0.56], [p.x, y + 0.6 + 1.75, p.z], { round: 0.03 });
  k.box(M.lamp, [0.24, 1.5, 0.6], [p.x, y + 2.75, p.z], { tone: [1, 1, 1] });
  k.box(M.lamp, [0.6, 1.5, 0.24], [p.x, y + 2.75, p.z], { tone: [1, 1, 1] });
  k.box(M.hewn, [0.78, 0.3, 0.78], [p.x, y + 4.25, p.z], { round: 0.03 });
  k.out.lamps.push(p.clone().setY(y + 2.8));
}

/** A bench on the ground at y: a thick slab on two blocks, its length along local x. */
function bench(k: Local, M: VillageMaterials, y: number): void {
  for (const s of [-1, 1]) k.box(M.hewn, [0.5, 0.46, 0.62], [s * 0.95, y + 0.23, 0], { round: 0.03 });
  k.box(M.hewn, [2.7, 0.24, 0.78], [0, y + 0.58, 0], { round: 0.04 });
}

/**
 * Builds the plaza into the Builder `b`. Meshes that stay separate (water) go into `group`.
 * `out.lamps` gets the lamp points (each wants a point light).
 */
export function buildPlaza(b: Builder, M: VillageMaterials, out: Out, group: THREE.Group): void {
  const r = b.r;
  const k = local(b, new THREE.Matrix4(), out);
  ground(k, M, r);
  well(k, M, group);
  for (const [a, hw] of PLAZA.streets) {
    const da = (hw + 1.2) / PLAZA.lamps;
    for (const s of [-1, 1]) lamp(k, M, polar(a + s * da, PLAZA.lamps, PLAZA.floor));
  }
  // benches up on the terrace, on the diagonals between the streets, facing the well
  const sorted = PLAZA.streets.map(([a]) => (a + Math.PI * 2) % (Math.PI * 2)).sort((x, y) => x - y);
  sorted.forEach((a, i) => {
    const next = (sorted[(i + 1) % sorted.length] as number) + (i === sorted.length - 1 ? Math.PI * 2 : 0);
    bench(local(b, frameAt((a + next) / 2, PLAZA.benches), out), M, TERRACE.y);
  });
}

/** A lamp post on the terrace at angle a, radius rr (between the houses). */
export function buildTerraceLamp(b: Builder, M: VillageMaterials, out: Out, a: number, rr: number): void {
  lamp(local(b, new THREE.Matrix4(), out), M, polar(a, rr, TERRACE.y));
}
