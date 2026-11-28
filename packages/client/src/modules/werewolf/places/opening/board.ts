import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Builder, stoneMat, type Tone, type Triple } from "../../../../stage/kit/builder.ts";
import { range, type Random } from "../../../../stage/kit/rng.ts";
import { hewnStone, weatheredStone } from "../../../../stage/kit/textures.ts";
import { makeTree, type TreeKind } from "../../../../stage/kit/trees.ts";

/* ------------------------------------------------------------------ *
 * The cursed board: a medieval-brutalist village carved on a round
 * stone game board, lying in a giant's forest.
 *
 * Units are the village's own metres; the board top is y = 0, +z faces
 * the viewer, the wolves wait behind (−z). From the centre out:
 *   well + A-frame · paved plaza in rings, villagers on drums round it
 *   · a ring of hewn houses and towers, the hall at the back · ring road
 *   · a canal with four bridges · moss, little pines, candles
 *   · the board's track of squares round the rim, some carved with eyes.
 *
 * Built like a house of the room kit: hewn blocks in world space, merged into
 * one mesh per material, metre UVs, a tone per block in vertex colours.
 * ------------------------------------------------------------------ */

type Pair = readonly [number, number];

export const BOARD = {
  plaza: 11,                // paved circle
  houses: [12.4, 22] as Pair, // the ring the houses stand in
  road: [22, 24.4] as Pair,
  canal: [24.6, 27.4] as Pair,
  green: [27.4, 31] as Pair,
  track: [31.2, 34] as Pair, // the board's squares
  edge: 35.2,               // the slab's outer face
  depth: 5.4,               // how far the slab stands above the forest floor
  villagers: { radius: 8.4, angles: [25, 68, 112, 150, -150, -112, -68, -25].map((d) => THREE.MathUtils.degToRad(d)) },
  streets: [[0, 0.3], [Math.PI, 0.16], [Math.PI / 2, 0.13], [-Math.PI / 2, 0.13]] as readonly Pair[], // [angle, half width (rad)]
};

const polar = (a: number, r: number, y = 0) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

type BoardMaterials = ReturnType<typeof makeMaterials>;

function makeMaterials() {
  const glow = (name: string, color: number, intensity: number) => new THREE.MeshStandardMaterial({ name, color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });
  return {
    // dark weathered greys; the candles bring the warmth
    wall:  stoneMat('wall',  weatheredStone({ tint: [72, 68, 64], seed: 5, grain: 'v', contrast: 1.2, pits: 0.7 }), 1.8, { bump: 2.0, tone: true }),
    hewn:  stoneMat('hewn',  weatheredStone({ tint: [80, 76, 70], seed: 8, grain: 'h', pits: 0.7 }), 1.6, { bump: 2.0, tone: true }),
    roof:  stoneMat('roof',  hewnStone({ rows: 9, tint: [40, 39, 42], seed: 14, gap: 4 }), 2.2, { bump: 1.5, rough: 0.8, tone: true }),
    pave:  stoneMat('pave',  weatheredStone({ tint: [66, 63, 60], seed: 21, grain: 'h', contrast: 0.9, dust: 0.6, pits: 0.5 }), 1.4, { bump: 1.2, rough: 0.55, tone: true }),
    board: stoneMat('board', weatheredStone({ tint: [46, 44, 46], seed: 33, grain: 'h', contrast: 0.8, dust: 0.3, pits: 0.4 }), 3.0, { bump: 1.2, rough: 0.5, tone: true }),
    moss:  new THREE.MeshStandardMaterial({ name: 'moss', color: 0x1b1f1a, roughness: 1, vertexColors: true }),
    void:  new THREE.MeshStandardMaterial({ name: 'void', color: 0x070605, roughness: 1, vertexColors: true }),
    wood:  new THREE.MeshStandardMaterial({ name: 'wood', color: 0x2a2018, roughness: 0.9, vertexColors: true }),
    iron:  new THREE.MeshStandardMaterial({ name: 'iron', color: 0x141312, roughness: 0.6, metalness: 0.7, vertexColors: true }),
    window: glow('window', 0xffa04a, 2.6),
    windowDim: glow('window-dim', 0xff8a3a, 0.9),
    door:  glow('door', 0xff7a2a, 0.35),
    rune:  glow('rune', 0xff2a14, 1.6),
    water: new THREE.MeshStandardMaterial({ name: 'water', color: 0x06080b, roughness: 0.06, metalness: 0.3, envMapIntensity: 1.2 }),
  };
}

/** A building's local frame: origin on the ground at its centre, +z facing the plaza. */
function frameAt(a: number, r: number, turn = 0): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(a + Math.PI + turn).setPosition(polar(a, r));
}

/** Blocks placed in a local frame, merged by the Builder. */
interface BoxOptions {
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly round?: number;
  readonly tone?: Tone;
}
function local(b: Builder, frame: THREE.Matrix4) {
  const box = (mat: THREE.Material, [w, h, d]: Triple, [x, y, z]: Triple, { rx = 0, ry = 0, rz = 0, round = 0.04, tone }: BoxOptions = {}) => {
    const g = new RoundedBoxGeometry(w, h, d, 1, Math.max(0.001, Math.min(round, w / 2.2, h / 2.2, d / 2.2)));
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z).applyMatrix4(frame);
    return b.add(mat, g, { tone: tone ?? b.tone() });
  };
  const geo = (mat: THREE.Material, g: THREE.BufferGeometry, tone?: Tone) => b.add(mat, g.applyMatrix4(frame), { tone: tone ?? b.tone() });
  return { box, geo };
}

/** Triangular prism under a gable, ridge along local x: span d, rise h, from y0, w long. */
function gablePrism(w: number, d: number, h: number, y0: number): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  // (u, v, e) → (x = w/2 − e, y = y0 + v, z = u): a proper rotation, so faces keep their winding
  return g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, w / 2, 0, 1, 0, y0, 1, 0, 0, 0, 0, 0, 0, 1));
}

/** Pyramid cap: four-sided spire, base half-width s at y0, tip at y0 + h. */
function spire(s: number, h: number, y0: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(s * Math.SQRT2, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, y0 + h / 2, 0);
  return g;
}

/**
 * A house: clad walls in slabs, slit windows (most lit), a steep slate roof.
 * The ridge runs across (along x) or front-to-back (`deep`), chosen per house.
 */
function house(b: Builder, M: BoardMaterials, frame: THREE.Matrix4, r: Random, { w, d, h, pitch = range(r, 0.85, 1.05), deep = r() < 0.4, stair = r() < 0.3, chimney = r() < 0.5 }: { w: number; d: number; h: number; pitch?: number; deep?: boolean; stair?: boolean; chimney?: boolean }): Triple[] {
  const { box } = local(b, frame);
  const lights: Triple[] = [];
  // the core and a plinth course
  box(M.wall, [w, h, d], [0, h / 2, 0], { round: 0.06 });
  box(M.hewn, [w + 0.3, 0.45, d + 0.3], [0, 0.22, 0], { round: 0.05 });
  // proud slabs on the faces, a few deep
  for (const side of [1, -1]) {
    for (let x = -w / 2 + 0.1; x < w / 2 - 0.3;) {
      const sw = Math.min(range(r, 0.6, 1.2), w / 2 - 0.1 - x);
      const sh = h * range(r, 0.55, 0.95), dz = range(r, 0.05, r() < 0.15 ? 0.3 : 0.14);
      box(M.wall, [sw - 0.05, sh, dz], [x + sw / 2, 0.45 + sh / 2, side * (d / 2 + dz / 2)], { round: 0.02 });
      x += sw;
    }
  }
  // windows: tall slits, lit warm or dark; the front gets a door
  const slits = Math.max(1, Math.round(w / 1.6));
  for (const side of [1, -1]) {
    for (let i = 0; i < slits; i++) {
      if (r() < 0.25) continue;
      const x = (i - (slits - 1) / 2) * (w / slits);
      const y = range(r, h * 0.45, h * 0.7);
      const lit = side > 0 ? r() < 0.75 : r() < 0.45;
      box(lit ? (r() < 0.6 ? M.window : M.windowDim) : M.void, [0.32, 0.8, 0.12], [x, y, side * (d / 2 + 0.19)], { round: 0.01, tone: [1, 1, 1] });
      if (lit && side > 0) lights.push([x, y, d / 2 + 0.6]);
    }
  }
  const doorX = range(r, -w / 4, w / 4);
  box(M.hewn, [1.3, 2.1, 0.2], [doorX, 1.3, d / 2 + 0.12], { round: 0.03 });
  box(M.void, [0.8, 1.6, 0.12], [doorX, 1.25, d / 2 + 0.18], { round: 0.01, tone: [1, 1, 1] });
  if (r() < 0.45) box(M.window, [0.07, 1.5, 0.05], [doorX + 0.36, 1.24, d / 2 + 0.25], { round: 0.005, tone: [1, 1, 1] });   // left ajar: a line of light
  box(M.hewn, [1.3, 0.3, 0.5], [doorX, 2.3, d / 2 + 0.3], { round: 0.03 });
  for (const sx of [1, -1]) {   // side slits
    if (r() < 0.5) box(r() < 0.6 ? M.window : M.void, [0.12, 0.7, 0.3], [sx * (w / 2 + 0.06), h * 0.6, range(r, -d / 4, d / 4)], { round: 0.01, tone: [1, 1, 1] });
  }

  // the roof: two slate slabs meeting at the ridge, gables filling the ends
  const [rw, rd] = deep ? [d, w] : [w, d];
  const turn = deep ? Math.PI / 2 : 0;
  const ov = 0.35, half = rd / 2 + ov, rise = (rd / 2) * Math.tan(pitch);
  const rot = new THREE.Matrix4().makeRotationY(turn);
  const roof = local(b, frame.clone().multiply(rot));
  roof.geo(M.wall, gablePrism(rw - 0.05, rd, rise, h));
  const slope = half / Math.cos(pitch);
  for (const s of [1, -1]) {
    roof.box(M.roof, [rw + 2 * ov, 0.26, slope], [0, h - ov * Math.tan(pitch) + (half / 2) * Math.tan(pitch) + 0.15, s * (half / 2)], { rx: s * pitch, round: 0.03 });
  }
  roof.box(M.hewn, [rw + 2 * ov + 0.1, 0.3, 0.36], [0, h + rise + 0.12, 0], { round: 0.04 });
  if (chimney) {
    const cx = range(r, -rw / 4, rw / 4), cz = range(r, -rd / 5, rd / 5);
    roof.box(M.hewn, [0.7, rise + 1.4, 0.7], [cx, h + rise / 2 + 0.5, cz], { round: 0.04 });
  }
  if (stair) {
    // an outside stair up the side to a door high in the wall
    const sx = r() < 0.5 ? 1 : -1, steps = Math.round(h * 2.2);
    for (let i = 0; i < steps; i++) {
      const y = (i + 1) * (h * 0.62) / steps;
      box(M.hewn, [0.9, y, 0.4], [sx * (w / 2 + 0.5), y / 2, d / 2 - 0.2 - i * 0.36], { round: 0.02 });
    }
    box(M.window, [0.12, 1.2, 0.7], [sx * (w / 2 + 0.07), h * 0.62 + 0.7, d / 2 - 0.2 - steps * 0.36 + 0.2], { round: 0.01, tone: [1, 1, 1] });
  }
  return lights;
}

/** A tower: stacked courses stepping in, slit windows, a corbelled crown and a spike. */
function tower(b: Builder, M: BoardMaterials, frame: THREE.Matrix4, r: Random, { s, h }: { s: number; h: number }): void {
  const { box, geo } = local(b, frame);
  const courses = Math.round(h / 1.6);
  let y = 0, k = s;
  for (let i = 0; i < courses; i++) {
    const ch = h / courses;
    box(i % 2 ? M.wall : M.hewn, [k * range(r, 0.97, 1.03), ch - 0.05, k * range(r, 0.97, 1.03)], [range(r, -0.04, 0.04), y + ch / 2, range(r, -0.04, 0.04)], { round: 0.05 });
    y += ch;
    if (i === 0) k *= 0.9;
  }
  // slits up the faces
  for (const [fx, fz, ry] of [[0, 1, 0], [1, 0, Math.PI / 2], [-1, 0, Math.PI / 2], [0, -1, 0]] as const) {
    for (let yy = 2.2; yy < h - 1.2; yy += range(r, 1.6, 2.6)) {
      if (r() < 0.3) continue;
      const lit = r() < (fz > 0 ? 0.7 : 0.4);
      box(lit ? M.window : M.void, [0.2, 0.9, 0.1], [fx * (k / 2 + 0.03), yy, fz * (k / 2 + 0.03)], { ry, round: 0.01, tone: [1, 1, 1] });
    }
  }
  // crown: a corbel band, merlons at the corners, a slate spike
  box(M.hewn, [k + 0.5, 0.45, k + 0.5], [0, h + 0.2, 0], { round: 0.05 });
  for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) box(M.hewn, [0.55, 0.8, 0.55], [cx * (k / 2), h + 0.8, cz * (k / 2)], { round: 0.04 });
  if (r() < 0.75) {
    geo(M.roof, spire(k * 0.42, range(r, 2.5, 4.5), h + 0.4));
    box(M.iron, [0.06, 1.4, 0.06], [0, h + 0.4 + 4.6, 0], { round: 0.005 });
  }
}

/** The hall at the head of the plaza: raised on a podium, a central stair, a tall gable. */
function hall(b: Builder, M: BoardMaterials, frame: THREE.Matrix4, r: Random): Triple[] {
  const { box } = local(b, frame);
  const w = 9, d = 7.5, base = 1.6, h = 6.5;
  box(M.hewn, [w + 1.2, base, d + 1.2], [0, base / 2, 0], { round: 0.06 });
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const y = (i + 1) * base / steps;
    box(M.hewn, [3.2 - i * 0.05, y, 0.42], [0, y / 2, d / 2 + 0.6 + (steps - i) * 0.42], { round: 0.02 });
  }
  const lights = house(b, M, frame.clone().multiply(new THREE.Matrix4().makeTranslation(0, base, 0)), r, { w, d, h, pitch: 0.95, deep: true, stair: false, chimney: false });
  // buttresses: tall slabs stepping off the front corners
  for (const sx of [1, -1]) {
    for (let i = 0; i < 3; i++) box(M.hewn, [0.8, h + base - i * 1.6, 0.8 + i * 0.4], [sx * (w / 2 + 0.3), (h + base - i * 1.6) / 2, d / 2 - 0.2 + i * 0.35], { round: 0.04 });
  }
  return lights.map(([x, y, z]): Triple => [x, y + base, z]);
}

/**
 * Builds the board and its village.
 * Returns { group, windows, candles (flame positions), water, materials }.
 */
export type Board = ReturnType<typeof buildBoard>;

export function buildBoard(seed = 7) {
  const M = makeMaterials();
  const b = new Builder(seed);
  const r = b.r;
  const group = new THREE.Group();
  group.name = 'board';
  const id = new THREE.Matrix4();
  const { box } = local(b, id);
  const windows: THREE.Vector3[] = [];
  const candles: THREE.Vector3[] = [];
  const L = BOARD;

  // ---- the slab: a round stone board, its edge chamfered and stepped like a die ----
  {
    const e = L.edge, D = L.depth;
    const prof = ([[e + 0.6, -D], [e + 0.6, -D + 0.9], [e, -D + 1.3], [e, -1.4], [e - 0.5, -0.9], [e - 0.5, -0.3], [e - 0.9, 0.02], [0, 0.02]] as const)
      .map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    const g = new THREE.LatheGeometry(prof, 160);
    b.add(M.board, g, { tone: [0.9, 0.9, 0.9] });
  }
  // the board's top surface: paving inside, moss outside the canal
  {
    const inner = new THREE.CircleGeometry(L.canal[0], 96).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
    b.add(M.pave, inner, { tone: [0.8, 0.8, 0.8] });
    const outer = new THREE.RingGeometry(L.canal[1], L.track[0], 128, 1).rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    b.add(M.moss, outer, { tone: [1, 1, 1] });
  }

  // ---- the track: squares round the rim, alternating, every fifth carved with a pair of eyes ----
  {
    const n = 44, [r0, r1] = L.track, rc = (r0 + r1) / 2, depth = r1 - r0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI / n;
      const p = polar(a, rc);
      const w = (2 * Math.PI * rc) / n - 0.22;
      const tone: Tone = i % 2 ? [0.62, 0.6, 0.6] : [1.15, 1.12, 1.1];
      box(M.board, [w, 0.32, depth - 0.2], [p.x, 0.12, p.z], { ry: a, round: 0.08, tone });
      if (i % 5 === 2) {
        // two slit eyes cut into the square, smouldering
        for (const s of [-1, 1]) {
          const q = p.clone().add(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(s * 0.55));
          box(M.rune, [0.16, 0.05, 1.1], [q.x, 0.29, q.z], { ry: a + s * 0.12, round: 0.02, tone: [1, 1, 1] });
        }
      }
    }
    // a raised lip inside the track
    const lip = 96;
    for (let i = 0; i < lip; i++) {
      const a = (i / lip) * Math.PI * 2, p = polar(a, r0 - 0.1);
      box(M.hewn, [(2 * Math.PI * (r0 - 0.1)) / lip - 0.03, 0.42, 0.3], [p.x, 0.2, p.z], { ry: a, round: 0.04 });
    }
  }

  // ---- the canal: a sunken ring of black water between two stone curbs, four bridges ----
  const [c0, c1] = L.canal;
  const water = new THREE.Mesh(new THREE.RingGeometry(c0 + 0.2, c1 - 0.2, 160, 1), M.water);
  {
    for (const [rr, out] of [[c0, -1], [c1, 1]] as const) {
      const n = Math.round((2 * Math.PI * rr) / 1.3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, p = polar(a, rr + out * 0.25);
        box(M.hewn, [(2 * Math.PI * rr) / n - 0.05, 1.4, 0.5], [p.x, -0.45, p.z], { ry: a, round: 0.05 });
      }
    }
    const bed = new THREE.RingGeometry(c0, c1, 128, 1).rotateX(-Math.PI / 2).translate(0, -1.0, 0);
    b.add(M.void, bed, { tone: [1, 1, 1] });
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.45;
    water.name = 'canal';
    group.add(water);
    for (const [a] of L.streets) {
      const len = c1 - c0 + 1.6, mid = (c0 + c1) / 2;
      const f = frameAt(a, mid);
      const lb = local(b, f);
      lb.box(M.hewn, [3.2, 0.5, len], [0, 0.12, 0], { round: 0.05 });
      for (const sx of [1, -1]) {
        lb.box(M.hewn, [0.35, 0.6, len], [sx * 1.6, 0.5, 0], { round: 0.04 });
        candles.push(polar(a, c0 - 0.8).add(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(sx * 1.7)).setY(1.35));
      }
      lb.box(M.hewn, [2.6, 0.7, 0.9], [0, -0.55, 0], { round: 0.05 });   // the arch's pier, seen in the water
    }
  }

  // ---- the plaza: concentric courses of paving, a curb ring, candles round its edge ----
  {
    for (let rr = 2.3; rr < L.plaza; rr += 0.56) {
      const n = Math.max(8, Math.round((2 * Math.PI * rr) / range(r, 0.6, 0.85)));
      const off = r() * Math.PI;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2, p = polar(a, rr);
        box(M.pave, [(2 * Math.PI * rr) / n - 0.04, 0.1, 0.52], [p.x, 0.06 + range(r, -0.008, 0.008), p.z], { ry: a, round: 0.02 });
      }
    }
    const n = 44;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, p = polar(a, L.plaza + 0.3);
      box(M.hewn, [(2 * Math.PI * (L.plaza + 0.3)) / n - 0.06, 0.32, 0.5], [p.x, 0.16, p.z], { ry: a, round: 0.04 });
    }
    // candles on short posts round the plaza, between the villagers
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.08;
      if (Math.abs(angDiff(a, 0)) < 0.14) continue;
      const p = polar(a, L.plaza - 0.6);
      const h = range(r, 0.5, 1.2);
      box(M.hewn, [0.22, h, 0.22], [p.x, h / 2, p.z], { round: 0.02 });
      candles.push(p.clone().setY(h + 0.12));
    }
  }

  // ---- the well ----
  {
    const n = 12, rr = 1.3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, p = polar(a, rr);
      box(M.hewn, [2 * Math.PI * rr / n - 0.05, 0.8, 0.45], [p.x, 0.4, p.z], { ry: a, round: 0.04 });
    }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(rr - 0.2, 32), M.water);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.5;
    group.add(pool);
    // the A-frame: a leaning pair of legs each side, a beam across, a chain down
    const top = 5.2, foot = 1.75, splay = 0.75;
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const a: Triple = [sx * foot, 0, sz * splay], t: Triple = [sx * 0.25, top, 0];
        const dx = t[0] - a[0], dy = t[1] - a[1], dz = t[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        const g = new RoundedBoxGeometry(0.26, len, 0.26, 1, 0.03);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()));
        g.translate(a[0] + dx / 2, dy / 2, a[2] + dz / 2);
        b.add(M.wood, g, { tone: b.tone() });
      }
    }
    box(M.wood, [1.1, 0.32, 2.0], [0, top + 0.08, 0], { round: 0.03 });
    box(M.iron, [0.04, 2.6, 0.04], [0, top - 1.35, 0], { round: 0.01 });
    const pail = new THREE.CylinderGeometry(0.18, 0.14, 0.28, 10).translate(0, top - 2.75, 0);
    b.add(M.wood, pail, { tone: b.tone() });
  }

  // ---- the houses: a ring of buildings facing the plaza, broken by four streets ----
  const inStreet = (a: number, pad: number) => L.streets.some(([s, hw]) => Math.abs(angDiff(a, s)) < hw + pad);
  const [h0, h1] = L.houses;
  // the hall at the back takes the head of the plaza
  const hallFrame = frameAt(Math.PI, h0 + 4.8);
  for (const [x, y, z] of hall(b, M, hallFrame, r)) windows.push(new THREE.Vector3(x, y, z).applyMatrix4(hallFrame));
  for (const row of [{ r: h0 + 2.6, depth: [4, 5.2] }, { r: h1 - 3, depth: [4, 5.5] }] as const) {
    let a = 0;
    while (a < Math.PI * 2) {
      const kind = r() < 0.24 ? 'tower' : 'house';
      const w = kind === 'tower' ? range(r, 2.6, 3.4) : range(r, 3.4, 5.6);
      const da = (w + range(r, 0.6, 1.6)) / row.r;
      const ac = a + da / 2;
      a += da;
      if (inStreet(ac, (w / 2 + 0.5) / row.r)) continue;
      if (Math.abs(angDiff(ac, Math.PI)) < (row.r < 18 ? 0.42 : 0.32)) continue;   // the hall
      const rr = row.r + range(r, -0.5, 0.5);
      const f = frameAt(ac, rr, range(r, -0.08, 0.08));
      if (kind === 'tower') {
        tower(b, M, f, r, { s: w, h: range(r, 9, 14) * (row.r < 18 ? 0.85 : 1) });
      } else {
        const d = range(r, row.depth[0], row.depth[1]), h = range(r, 3.2, 5.2) + (row.r > 18 ? 1 : 0);
        for (const [x, y, z] of house(b, M, f, r, { w, d, h })) windows.push(new THREE.Vector3(x, y, z).applyMatrix4(f));
      }
    }
  }

  // ---- greenery: little pines between the houses and out on the moss ----
  const treeParts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const plant = (p: THREE.Vector3, s: number, kind: TreeKind) => {
    const t = makeTree(r, kind);
    t.position.copy(p);
    t.scale.setScalar(s);
    t.updateMatrix();
    for (const part of t.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      const list = treeParts.get(part.material) ?? [];
      list.push(part.geometry.clone().applyMatrix4(t.matrix));
      treeParts.set(part.material, list);
    }
  };
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    if (inStreet(a, 0.06)) continue;
    const k = r();
    plant(polar(a, range(r, L.green[0] + 0.6, L.green[1] - 0.4)), k < 0.22 ? range(r, 0.22, 0.32) : range(r, 0.16, 0.3), k < 0.22 ? 'bare' : k < 0.6 ? 'spruce' : 'fir');
  }
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    if (inStreet(a, 0.04) || Math.abs(angDiff(a, Math.PI)) < 0.5) continue;
    plant(polar(a, range(r, L.road[0] - 0.4, L.road[1] - 0.2)), range(r, 0.12, 0.2), 'spruce');
  }
  for (const [mat, geos] of treeParts) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.name = `board-trees-${mat.name}`;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  // candles on posts along the outer green and the road
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + range(r, -0.04, 0.04);
    if (inStreet(a, -0.02)) continue;
    const p = polar(a, i % 2 ? L.green[0] + 0.5 : L.road[0] + 0.3);
    const h = range(r, 0.6, 1.4);
    box(M.hewn, [0.2, h, 0.2], [p.x, h / 2, p.z], { round: 0.02 });
    candles.push(p.clone().setY(h + 0.12));
  }

  group.add(b.build('board-stone'));
  return { group, windows, candles, water, materials: M };
}

