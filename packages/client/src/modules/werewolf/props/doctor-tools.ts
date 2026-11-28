import * as THREE from "three";
import { bar, Facets, finishProp, hammeredMaterial, lathe, ring, V, type Prop } from "../../../stage/kit/facets.ts";
import { range, rng, type Random } from "../../../stage/kit/rng.ts";
import { hammered, weave } from "../../../stage/kit/textures.ts";

/* ------------------------------------------------------------------ *
 * The doctor's tools: objects, not characters.
 *
 *  makeMortar     — an eight-sided mortar of dark hammered stone on a
 *                   small foot, a cross cut into its front face, and
 *                   the pestle leaning on its rim. With `fill`, what is
 *                   in the bowl glows: the doctor's instrument.
 *  makeBandages   — a roll of pale linen with a red cross, bound by a
 *                   leather strap to a smaller roll, leaning on a roll
 *                   of dark leather.
 *  makeApothecary — two stoppered bottles in iron frames, one of red
 *                   and one of amber, either side of a tall jar with a
 *                   dried sprig inside.
 *
 * Each takes { size (metres tall), seed } and returns a Prop. The
 * origin is on the ground under the middle. Everything is authored in
 * design units and scaled once (see the kit's facets.ts).
 *
 * Glass is cheap on purpose: a thin see-through shell over a solid of
 * liquid, no refraction, so these can stand in any scene without a
 * transmission pass.
 * ------------------------------------------------------------------ */

const STONE = "#463f37";
const GLOW = 0.32; // how much of its own colour a liquid gives back, as if lit through
const WEAR = 0.3; // how much lighter the stone's edges are than the middle of each plate
const Y = V(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);
type Pair = readonly [number, number];
/** Stand something built along +y at `at`, pointing along `dir`. */
const along = (at: THREE.Vector3, dir: THREE.Vector3, scale = 1) => new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()), V(scale, scale, scale));
const stoneMaterial = (name: string, seed: number) => hammeredMaterial(name, { tile: 0.13, seed: 11 + seed, metal: 0.35, rough: 0.7, bump: 2.2 });
const at = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;

// ---------------------------------------------------------------- mortar
function buildMortar(seed: number, color: string, fill: string | null) {
  const r = rng(seed), F = new Facets(r, { wear: WEAR }), N = 8;
  const mark = fill ? new Facets(r) : null; // with a fill, the floor of the cut cross takes a little of its light
  const C = new THREE.Color(color), INNER = C.clone().multiplyScalar(0.62), PESTLE = C.clone().multiplyScalar(1.1);
  const R = 0.56;
  // the foot
  lathe(F, [[0, 0], [0.315, 0], [0.315, 0.14], [0.295, 0.165], [0, 0.165]], N, C);

  // the body. Eight upright faces, each drawn down to a point on the foot, a dark facet between each pair of
  // points; above them a rim band leaning in, and a small facet clipping each corner where three plates meet.
  const A = ring(0.535, 0.82, N), lip = ring(0.515, 0.85, N), mouth = ring(0.405, 0.85, N); // the rim's outer edge, its top, the bowl's mouth
  const B = ring(R, 0.7, N), K = ring(R, 0.43, N); // top and bottom of the upright faces
  const P = ring(0.3, 0.155, N, 0); // their points: P[k] under the face that ends at corner k
  const CLIP = 0.11, DROP = 0.1;
  const axis = V(0, 0.5, 0);
  const cornerOf = (j: number) => {
    const here = at(B, j);
    return { before: here.clone().lerp(at(B, j - 1), CLIP), after: here.clone().lerp(at(B, j + 1), CLIP), below: here.clone().setY(here.y - DROP) };
  };
  for (let j = 0; j < N; j++) {
    const k = j + 1, cj = cornerOf(j), ck = cornerOf(k);
    const face = [cj.below, cj.after, ck.before, ck.below, at(K, k), at(K, j)];
    if (j === N - 1) crossFace(F, face, C, axis, mark); // the face that looks along +z
    else F.poly(face, C, axis);
    F.poly([at(K, j), at(K, k), at(P, k)], C, axis); // the face's point
    F.poly([at(P, j), at(P, k), at(K, j)], C.clone().multiplyScalar(0.86), axis); // between two points
    F.poly([cj.before, cj.after, cj.below], C.clone().multiplyScalar(1.12), axis); // the clipped corner
    F.poly([at(A, j), at(A, k), ck.before, cj.after], C, axis); // the rim band
    F.poly([at(A, j), cj.after, cj.before], C, axis);
    F.poly([at(A, j), at(A, k), at(lip, k), at(lip, j)], C, axis);
    F.poly([at(lip, j), at(lip, k), at(mouth, k), at(mouth, j)], C, V(0, 0.3, 0));
  }
  // the bowl
  lathe(F, [[0.405, 0.85], [0.385, 0.68], [0.3, 0.46], [0.13, 0.33], [0, 0.31]], N, INNER, { inward: true });
  // the pestle: thick where it grinds, a faceted knob to hold, leaning on the rim
  lathe(F, [[0, 0], [0.1, 0.025], [0.15, 0.12], [0.1, 0.72], [0.095, 0.76], [0.145, 0.81], [0.155, 0.9], [0.1, 0.985], [0, 1.0]], N, PESTLE, { matrix: along(V(-0.13, 0.36, 0.03), V(0.6, 0.72, -0.2)), phase: 0 });

  const stone = stoneMaterial("mortar-stone", seed);
  const body = new THREE.Group();
  body.add(new THREE.Mesh(F.geometry(), stone));
  // what is being ground: a low heap in the bowl that gives its own light, and a trace of it in the cut cross
  let glow: ((level: number) => void) | null = null;
  const materials: THREE.Material[] = [stone];
  if (fill && mark) {
    const G = new Facets(r);
    lathe(G, [[0.325, 0.52], [0.19, 0.545], [0, 0.56]], N, WHITE, { tone: 0.14 });
    const lit = (name: string) =>
      new THREE.MeshStandardMaterial({ name, vertexColors: true, color: new THREE.Color(fill).multiplyScalar(0.3), emissive: fill, emissiveIntensity: 1, roughness: 0.55, flatShading: true, side: THREE.DoubleSide });
    const paste = lit("mortar-fill"), trace = lit("mortar-mark");
    body.add(new THREE.Mesh(G.geometry(), paste), new THREE.Mesh(mark.geometry(), trace));
    materials.push(paste, trace);
    glow = (level) => {
      paste.emissiveIntensity = 0.35 + level * 2.4;
      trace.emissiveIntensity = 0.06 + level * 0.5;
    };
    glow(0.3);
  }
  return { body, height: 0.85, materials, glow, heart: V(0, 0.57, 0) };
}

/**
 * An upright face of the mortar with the cross cut into it: the plate round the cross, the walls of the cut and
 * its floor. `face`: the plate's corners, all in one plane square to +z. `mark`: where the floor goes instead, when
 * it is to glow.
 */
function crossFace(F: Facets, face: readonly THREE.Vector3[], C: THREE.Color, inside: THREE.Vector3, mark: Facets | null = null): void {
  const z = (face[0] as THREE.Vector3).z, DEPTH = 0.04;
  const cy = (Math.max(...face.map((p) => p.y)) + Math.min(...face.map((p) => p.y))) / 2 + 0.01;
  const w = 0.03, h = 0.115, l = 0.1; // half the arm's width, half the cross's height, half its width
  // the cross's outline, anticlockwise from the top arm's right corner
  const cross = ([[w, h], [-w, h], [-w, w], [-l, w], [-l, -w], [-w, -w], [-w, -h], [w, -h], [w, -w], [l, -w], [l, w], [w, w]] as const).map(([x, y]): Pair => [x, cy + y]);
  const shape = new THREE.Shape(face.map((p) => new THREE.Vector2(p.x, p.y)));
  shape.holes.push(new THREE.Path(cross.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ShapeGeometry(shape), p = g.getAttribute("position"), index = Array.from(g.index?.array ?? []);
  // light at the plate's own edges, darker toward the cut: the same wear the other plates have
  const light = C.clone().multiplyScalar(1 + F.wear), dark = C.clone().multiplyScalar(1 - F.wear * 0.5);
  const point = (i: number) => V(p.getX(i), p.getY(i), z), shade = (i: number) => (i < face.length ? light : dark);
  for (let i = 0; i + 2 < index.length; i += 3) {
    const [a, b, c] = [index[i] as number, index[i + 1] as number, index[i + 2] as number];
    F.tri(point(a), point(b), point(c), shade(a), shade(b), shade(c), inside);
  }
  g.dispose();
  // the cut: its walls catch a little light, its floor none
  const wall = C.clone().multiplyScalar(0.3), floor = C.clone().multiplyScalar(0.22), wear = F.wear;
  F.wear = 0;
  const heart = V(0, cy, z - DEPTH / 2);
  cross.forEach(([x, y], i) => {
    const [nx, ny] = at(cross, i + 1);
    F.poly([V(x, y, z), V(nx, ny, z), V(nx, ny, z - DEPTH), V(x, y, z - DEPTH)], wall, heart, 0.05, true);
  });
  for (const [x0, x1, y0, y1] of [[-w, w, -h, h], [-l, -w, -w, w], [w, l, -w, w]] as const) {
    (mark ?? F).poly([V(x0, cy + y0, z - DEPTH), V(x1, cy + y0, z - DEPTH), V(x1, cy + y1, z - DEPTH), V(x0, cy + y1, z - DEPTH)], mark ? WHITE : floor, inside, 0);
  }
  F.wear = wear;
}

export interface ToolOptions {
  /** Its height in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly color?: string;
}

export interface Mortar extends Prop {
  /** With a fill: sets how brightly it glows, 0..1. */
  readonly glow: ((level: number) => void) | null;
  /** Where its light is, from its origin. */
  readonly heart: THREE.Vector3;
}

/** `fill`: a colour, for something in the bowl that glows. */
export function makeMortar({ size = 0.16, seed = 3, color = STONE, fill = null }: ToolOptions & { readonly fill?: string | null } = {}): Mortar {
  const { body, height, materials, glow, heart } = buildMortar(seed, color, fill);
  return { ...finishProp("mortar", body, height, size, materials), glow, heart: heart.multiplyScalar(size / height) };
}

// ---------------------------------------------------------------- bandages
/** A wound roll standing on its end: the side, and both ends stepped where the layers show. */
function rollGeometry(R: number, H: number, { core = 0.04, layers = 6, sides = 24, wobble = 0.018 }: { core?: number; layers?: number; sides?: number; wobble?: number } = {}): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [], depth = 0.12, STEP = 0.045; // how deep the gaps between the layers show at the ends
  const layerAt = (k: number) => core + ((R - core) * k) / layers;
  pts.push(new THREE.Vector2(0.001, depth), new THREE.Vector2(core, 0.012));
  for (let k = 1; k <= layers; k++) pts.push(new THREE.Vector2(layerAt(k) - 0.014, k % 2 ? STEP : 0.004), new THREE.Vector2(layerAt(k), k % 2 ? 0.004 : STEP));
  pts.push(new THREE.Vector2(R, 0.03), new THREE.Vector2(R, H - 0.03));
  for (let k = layers; k >= 1; k--) pts.push(new THREE.Vector2(layerAt(k), H - (k % 2 ? 0.004 : STEP)), new THREE.Vector2(layerAt(k) - 0.014, H - (k % 2 ? STEP : 0.004)));
  pts.push(new THREE.Vector2(core, H - 0.012), new THREE.Vector2(0.001, H - depth));
  const g = new THREE.LatheGeometry(pts, sides);
  // cloth is never quite round
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z);
    const k = 1 + wobble * (Math.sin(a * 3 + y * 5) + 0.6 * Math.sin(a * 5 - y * 9));
    p.setXYZ(i, x * k, y, z * k * 0.94);
  }
  g.computeVertexNormals();
  return g;
}

function buildBandages(seed: number) {
  const felt = hammered({ seed: 21 + seed });
  felt.repeat.set(5, 4);
  const maps: THREE.Texture[] = [felt];
  const cloth = (name: string, color: string, tint: string) => {
    const map = weave({ tint, pitch: 3 });
    map.repeat.set(26, 16);
    maps.push(map);
    return new THREE.MeshStandardMaterial({ name, color, map, roughness: 1, bumpMap: felt, bumpScale: 1.4 });
  };
  const linen = cloth("bandage-linen", "#bdb5a6", "#b4ac9c");
  const leather = new THREE.MeshStandardMaterial({ name: "bandage-leather", color: "#3a2518", roughness: 0.72, bumpMap: felt, bumpScale: 1.8 });
  const mark = new THREE.MeshStandardMaterial({ name: "bandage-cross", color: "#521c0e", emissive: "#7a1408", emissiveIntensity: 0.4, roughness: 1, bumpMap: felt, bumpScale: 1.4 });

  const R = 0.27, H = 1.0;
  const body = new THREE.Group();
  // the dark roll lies on its side; the pale one leans on it
  const darkRoll = new THREE.Mesh(rollGeometry(0.21, 0.52, { layers: 7 }), leather);
  darkRoll.rotation.set(Math.PI / 2, 0, 0);
  darkRoll.rotation.z = -0.3;
  darkRoll.position.set(-0.4, 0.2, -0.3);
  body.add(darkRoll);

  const bound = new THREE.Group(); // the pale roll, its cross, the strap and the small roll the strap holds to it
  bound.add(new THREE.Mesh(rollGeometry(R, H), linen));
  // the cross: two patches wrapped onto the roll, facing forward
  const patch = (width: number, height: number) => {
    const g = new THREE.CylinderGeometry(R + 0.006, R + 0.006, height, 8, 1, true, -width / R / 2, width / R);
    g.scale(1, 1, 0.94);
    g.translate(0, 0.66, 0);
    return new THREE.Mesh(g, mark);
  };
  bound.add(patch(0.085, 0.3), patch(0.29, 0.085));
  const small = new THREE.Mesh(rollGeometry(0.115, 0.56, { layers: 4, sides: 18 }), linen);
  small.rotation.z = -Math.PI / 2;
  small.position.set(-0.05, 0.4, -0.37);
  bound.add(small);
  // the strap goes round both
  const band = ([[0.285, -0.055], [0.306, -0.055], [0.306, 0.055], [0.285, 0.055], [0.285, -0.055]] as const).map(([x, y]) => new THREE.Vector2(x, y));
  const strap = new THREE.Mesh(new THREE.LatheGeometry(band, 28), leather);
  strap.scale.z = 1.3;
  strap.position.set(0, 0.4, -0.115);
  strap.rotation.z = 0.05;
  bound.add(strap);
  bound.rotation.z = 0.13;
  bound.position.set(0.04, 0.03, 0);
  body.add(bound);
  return { body, height: 1.0, materials: [linen, leather, mark], maps };
}

export function makeBandages({ size = 0.2, seed = 3 }: ToolOptions = {}): Prop {
  const { body, height, materials, maps } = buildBandages(seed);
  const prop = finishProp("bandages", body, height, size, materials);
  return {
    ...prop,
    dispose() {
      prop.dispose();
      for (const map of maps) map.dispose();
    },
  };
}

// ---------------------------------------------------------------- bottles and the herb jar

/**
 * Liquid standing in a bottle: dark and deep at the foot, brighter toward the top, a pale line where it climbs the
 * glass, and a few bubbles caught at the surface. `radius`: the inside of the glass; from `y0` up to `y1`.
 */
function pour(F: Facets, M: THREE.Matrix4, radius: number, y0: number, y1: number, tint: THREE.Color, N = 8): void {
  const deep = tint.clone().multiplyScalar(0.35), mid = tint.clone().multiplyScalar(0.9), bright = tint.clone().multiplyScalar(1.6);
  const line = tint.clone().multiplyScalar(2.4), face = tint.clone().multiplyScalar(1.25);
  const rim = 0.009, half = (y0 + y1) / 2;
  const rings = ([[y0, deep], [half, mid], [y1 - rim, bright], [y1, line]] as const).map(([y, c]) => ({ pts: ring(radius, y, N, 0.5, M), c }));
  const onAxis = (y: number) => V(0, y, 0).applyMatrix4(M);
  for (let i = 0; i < rings.length - 1; i++) {
    const a = at(rings, i), b = at(rings, i + 1), inside = onAxis((y0 + y1) / 2);
    for (let j = 0; j < N; j++) {
      F.tri(at(a.pts, j), at(a.pts, j + 1), at(b.pts, j + 1), a.c, a.c, b.c, inside);
      F.tri(at(a.pts, j), at(b.pts, j + 1), at(b.pts, j), a.c, b.c, b.c, inside);
    }
  }
  // the surface: paler at the glass, where the liquid climbs it
  const top = at(rings, -1).pts, centre = onAxis(y1), below = onAxis(y0);
  for (let j = 0; j < N; j++) F.tri(centre, at(top, j), at(top, j + 1), face, line, line, below);
  // bubbles at the meniscus
  for (let i = 0; i < 3; i++) {
    const a = range(F.r, 0, Math.PI * 2), d = radius * range(F.r, 0.78, 0.93), size = range(F.r, 0.008, 0.014);
    const where = V(Math.sin(a) * d, y1 - size * 0.4, Math.cos(a) * d);
    lathe(F, [[0, 0], [size, size * 0.5], [size, size * 1.1], [0, size * 1.6]], 5, bright, { matrix: M.clone().multiply(along(where, Y)), tone: 0 });
  }
}

interface Parts {
  readonly stone: Facets;
  readonly glass: Facets;
  readonly liquid: Facets;
}

/** A stoppered bottle in an iron frame, one design unit tall, built at `M`. `level`: how full; `tint`: of what. */
function bottle({ stone, glass, liquid }: Parts, M: THREE.Matrix4, C: THREE.Color, { level, tint }: { level: number; tint: THREE.Color }): void {
  const N = 8, o = { matrix: M };
  const corner = (radius: number, y: number, j: number) => at(ring(radius, y, N, 0.5, M), j);
  lathe(stone, [[0, 0], [0.3, 0], [0.3, 0.07], [0.27, 0.1], [0, 0.1]], N, C, o);
  lathe(glass, [[0.25, 0.1], [0.25, 0.62], [0.115, 0.76], [0.115, 0.8]], N, WHITE, { ...o, tone: 0 });
  pour(liquid, M, 0.24, 0.102, level, tint);
  // iron posts up every other corner, raking in over the shoulder to the collar
  for (let j = 0; j < N; j += 2) {
    bar(stone, corner(0.262, 0.09, j), corner(0.262, 0.635, j), 0.05, C);
    bar(stone, corner(0.262, 0.62, j), corner(0.13, 0.78, j), 0.042, C);
  }
  lathe(stone, [[0.1, 0.775], [0.165, 0.775], [0.165, 0.84], [0.1, 0.84]], N, C, o); // collar
  lathe(stone, [[0, 0.84], [0.16, 0.84], [0.19, 0.87], [0.19, 0.965], [0.15, 1.0], [0, 1.0]], N, C, o); // stopper
}

/** A dried sprig: a bent stem, twigs each ending in a bud, a few leaves. Stands on the origin of `M`, about 0.8 tall. */
function sprig(F: Facets, r: Random, M: THREE.Matrix4, GOLD: THREE.Color): void {
  const pt = (v: THREE.Vector3) => v.clone().applyMatrix4(M);
  const stem = [V(0, 0, 0)];
  for (let i = 0; i < 5; i++) stem.push(at(stem, i).clone().add(V(range(r, -0.04, 0.04), 0.155, range(r, -0.04, 0.04))));
  for (let i = 0; i < 5; i++) bar(F, pt(at(stem, i)), pt(at(stem, i + 1)), 0.03 - i * 0.004, GOLD, { sides: 5 });
  const bud = (where: THREE.Vector3, dir: THREE.Vector3, k = 1) => lathe(F, [[0, 0], [0.028, 0.012], [0.036, 0.045], [0.02, 0.072], [0, 0.082]], 5, GOLD, { matrix: M.clone().multiply(along(where, dir, k)), tone: 0.2 });
  bud(at(stem, 5), V(0.1, 1, 0), 1.6);
  for (let i = 0; i < 18; i++) {
    const t = range(r, 0.9, 4.9), s = Math.floor(t), base = at(stem, s).clone().lerp(at(stem, s + 1), t - s);
    const a = (i / 18) * Math.PI * 2 * 3.4 + range(r, -0.3, 0.3);
    const dir = V(Math.cos(a), range(r, 0.6, 1.2), Math.sin(a)).normalize();
    const end = base.clone().addScaledVector(dir, range(r, 0.11, 0.2));
    bar(F, pt(base), pt(end), 0.012, GOLD, { sides: 4 });
    bud(end, dir, range(r, 1.0, 1.5));
    if (i % 2) {
      // a leaf: a folded diamond off the twig
      const side = new THREE.Vector3().crossVectors(dir, Y).normalize(), from = base.clone().lerp(end, 0.35);
      const tip = from.clone().addScaledVector(side, 0.09).add(V(0, 0.03, 0)), mid = from.clone().lerp(tip, 0.5);
      F.poly([pt(from), pt(mid.clone().addScaledVector(dir, 0.025)), pt(tip), pt(mid.clone().addScaledVector(dir, -0.025))], GOLD, pt(mid.clone().add(V(0, -1, 0))), 0.2);
    }
  }
}

function buildApothecary(seed: number, color: string) {
  const r = rng(seed), C = new THREE.Color(color);
  const parts: Parts = { stone: new Facets(r, { wear: WEAR }), glass: new Facets(r), liquid: new Facets(r) };
  const herb = new Facets(r);
  const stand = (x: number, z: number, k = 1) => new THREE.Matrix4().compose(V(x, 0, z), new THREE.Quaternion(), V(k, k, k));

  bottle(parts, stand(-0.82, 0.1), C, { level: 0.585, tint: new THREE.Color("#470705") });
  bottle(parts, stand(0.82, 0.1, 0.94), C, { level: 0.44, tint: new THREE.Color("#84500e") });

  // the jar: a wide plinth, a tall pane of glass between four posts, a heavy lid cut to a low point
  const N = 8, M = stand(0, -0.08), o = { matrix: M };
  lathe(parts.stone, [[0, 0], [0.5, 0], [0.5, 0.14], [0.44, 0.19], [0, 0.19]], N, C, o);
  lathe(parts.glass, [[0.37, 0.19], [0.37, 1.12]], N, WHITE, { ...o, tone: 0 });
  for (let j = 0; j < N; j += 2) bar(parts.stone, at(ring(0.395, 0.18, N, 0.5, M), j), at(ring(0.395, 1.13, N, 0.5, M), j), 0.07, C);
  lathe(parts.stone, [[0.3, 1.1], [0.43, 1.1], [0.43, 1.2], [0.3, 1.2]], N, C, o);
  lathe(parts.stone, [[0, 1.2], [0.5, 1.2], [0.5, 1.38], [0.36, 1.5], [0, 1.53]], N, C, o);
  lathe(parts.stone, [[0.33, 0.19], [0.2, 0.235], [0, 0.245]], 6, C.clone().multiplyScalar(0.45), o); // a bed of dark earth
  sprig(herb, r, M.clone().multiply(stand(0, 0, 1.08).setPosition(0, 0.22, 0)), new THREE.Color("#8a6524"));

  const stone = stoneMaterial("apothecary-stone", seed);
  const glass = new THREE.MeshStandardMaterial({
    name: "apothecary-glass", color: "#5f6a66", transparent: true, opacity: 0.2, roughness: 0.06, metalness: 0, flatShading: true,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6,
  });
  // the liquid is lit through: it gives back its own colour, most where you look along its surface (its thin edges)
  const liquid = new THREE.MeshStandardMaterial({ name: "apothecary-liquid", vertexColors: true, roughness: 0.08, flatShading: true, transparent: true, opacity: 0.96 });
  const glow = { value: GLOW };
  liquid.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = glow;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          totalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.3 + 1.5 * edge * edge);
        }`,
      );
  };
  const dried = new THREE.MeshStandardMaterial({ name: "apothecary-herb", vertexColors: true, roughness: 0.8, metalness: 0.15, flatShading: true, side: THREE.DoubleSide });
  const body = new THREE.Group();
  const order = (mesh: THREE.Mesh, n: number) => {
    mesh.renderOrder = n;
    return mesh;
  };
  body.add(
    new THREE.Mesh(parts.stone.geometry(), stone), new THREE.Mesh(herb.geometry(), dried),
    order(new THREE.Mesh(parts.liquid.geometry(), liquid), 1), order(new THREE.Mesh(parts.glass.geometry(), glass), 2),
  );
  return { body, height: 1.53, materials: [stone, glass, liquid, dried] };
}

export function makeApothecary({ size = 0.3, seed = 3, color = STONE }: ToolOptions = {}): Prop {
  const { body, height, materials } = buildApothecary(seed, color);
  return finishProp("apothecary", body, height, size, materials);
}
