import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { stoneMat, type Builder, type Tone, type Triple } from "../../../../stage/kit/builder.ts";
import { range, type Random } from "../../../../stage/kit/rng.ts";
import { weatheredStone } from "../../../../stage/kit/textures.ts";

/* ------------------------------------------------------------------ *
 * Brutalist houses: what a great architect's civilisation left behind
 *
 * The language, held strictly:
 *  - a building is an aggregate of plain orthogonal volumes: a tall
 *    shaft, a low block, a slab leaning on them
 *  - walls are a skin of cast panels on a regular formwork grid, flush,
 *    joined by hairline seams; openings are cuts through that skin, so
 *    every window and door is a deep reveal
 *  - roofs are not roofs but slabs, and never pitched both ways: a
 *    volume is flat-topped, or covered by one ramp of thick slabs whose
 *    seams run down the slope, its low edge carried out as a canopy;
 *    raking buttresses of the same slabs lean against the towers and
 *    run down to the ground
 *  - towers end flat on a thin coping, or in two fins, or cut by a slope
 *  - few openings, all vertical; portals in projecting box frames
 *
 * Scale is the reference's: a portal is 3 m, a storey ~3 m, towers
 * 13–18 m, three to five times the well.
 *
 * Everything goes into a Builder (one mesh per material for the whole
 * village). A house is built in its own frame: origin on the ground at
 * the footprint centre, +z facing the plaza.
 * ------------------------------------------------------------------ */

type Pair = readonly [number, number];
/** [x0, x1, y0, y1] on a face. */
type Hole = readonly [number, number, number, number];
type Clip = (x: number, y: number) => number;

/** World points the houses leave for whoever lights and animates the village. */
export interface Out {
  readonly smoke: THREE.Vector3[];
  readonly lanterns: THREE.Vector3[];
  readonly doors: THREE.Vector3[];
  readonly lamps: THREE.Vector3[];
}

export type HouseMaterials = ReturnType<typeof makeMaterials>;

export function makeMaterials() {
  const glow = (name: string, color: number, intensity: number) => new THREE.MeshStandardMaterial({ name, color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });
  return {
    // one cast stone throughout, a little lighter on the skin; the lights bring the colour
    core:  stoneMat('core',  weatheredStone({ tint: [46, 45, 44], seed: 3, grain: 'v', contrast: 0.8 }), 2.4, { bump: 1.0, tone: true }),
    panel: stoneMat('panel', weatheredStone({ tint: [100, 98, 95], seed: 5, grain: 'v', contrast: 0.6, dust: 0.5, pits: 0.5 }), 3.2, { bump: 1.8, rough: 0.85, tone: true }),
    slab:  stoneMat('slab',  weatheredStone({ tint: [84, 83, 82], seed: 14, grain: 'v', contrast: 0.7, dust: 0.8, pits: 0.6 }), 3.0, { bump: 1.8, rough: 0.7, tone: true }),
    wall:  stoneMat('wall',  weatheredStone({ tint: [92, 90, 87], seed: 8, grain: 'v', contrast: 0.75, dust: 0.6, pits: 0.6 }), 3.0, { bump: 2.0, rough: 0.9, tone: true }),
    hewn:  stoneMat('hewn',  weatheredStone({ tint: [80, 78, 74], seed: 12, grain: 'h', pits: 0.8 }), 1.8, { bump: 2.0, tone: true }),
    dark:  stoneMat('dark',  weatheredStone({ tint: [56, 55, 54], seed: 17, grain: 'h', contrast: 0.9, pits: 0.6 }), 1.8, { bump: 1.6, tone: true }),
    wood:  new THREE.MeshStandardMaterial({ name: 'wood', color: 0x241d17, roughness: 0.85, vertexColors: true }),
    iron:  new THREE.MeshStandardMaterial({ name: 'iron', color: 0x161514, roughness: 0.55, metalness: 0.75, vertexColors: true }),
    void:  new THREE.MeshStandardMaterial({ name: 'void', color: 0x060505, roughness: 1, vertexColors: true }),
    window: glow('window', 0xffa24c, 2.6),
    windowDim: glow('window-dim', 0xff7426, 1.0),
    lamp:  glow('lamp', 0xffc27a, 3.2),
    seam:  glow('seam', 0xffc888, 5.0),   // the light inside a memorial's cross
    doorway: doorway(),
  };
}

/**
 * An open doorway: a lit room seen through the reveal, brightest at the floor where the light
 * spills out, dim toward the head. The gradient runs in world height (the Builder's metre UVs
 * put world y in v), set for a portal standing on the terrace.
 */
function doorway(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const x = c.getContext('2d') as CanvasRenderingContext2D, g = x.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#d8d8d8'); g.addColorStop(0.75, '#5a5a5a'); g.addColorStop(1, '#262626');
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(0, 1 / 3.2);
  t.offset.set(0, -1.6 / 3.2);   // terrace 1.0 + plinth 0.6 → v = 0 at the threshold
  return new THREE.MeshStandardMaterial({ name: 'doorway', color: 0x000000, emissive: 0xff8a40, emissiveMap: t, emissiveIntensity: 1.6, roughness: 1 });
}

// ---------------- placing blocks in a frame ----------------
/** Blocks placed in a local frame and merged by the Builder. `sub` nests a frame. */
export interface BoxOptions {
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly round?: number;
  readonly tone?: Tone;
  readonly shade?: number;
  readonly top?: boolean;
}
export interface Local {
  box(mat: THREE.Material, size: Triple, at: Triple, o?: BoxOptions): THREE.BufferGeometry;
  geo(mat: THREE.Material, g: THREE.BufferGeometry, tone?: Tone, shade?: number): THREE.BufferGeometry;
  sub(m: THREE.Matrix4): Local;
  at(x: number, y: number, z: number): THREE.Vector3;
  readonly frame: THREE.Matrix4;
  readonly out: Out;
}

export function local(b: Builder, frame: THREE.Matrix4, out: Out): Local {
  /** `shade`: darken every face but the box's own front (+z, or +y with `top`), as the joints and reveals of cast stone read dark. */
  const box: Local["box"] = (mat, [w, h, d], [x, y, z], { rx = 0, ry = 0, rz = 0, round = 0, tone, shade = 0, top = false } = {}) => {
    const front = new THREE.Vector3(0, top ? 1 : 0, top ? 0 : 1).applyEuler(new THREE.Euler(rx, 0, 0)).applyEuler(new THREE.Euler(0, ry, 0)).applyEuler(new THREE.Euler(0, 0, rz)).transformDirection(frame);
    const g = round > 0
      ? new RoundedBoxGeometry(w, h, d, 1, Math.min(round, w / 2.2, h / 2.2, d / 2.2))
      : new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z).applyMatrix4(frame);
    return darken(b.add(mat, g, { tone: tone ?? b.tone() }), front, shade);
  };
  /** Any geometry; `shade` darkens all but its +z faces, as for `box`. */
  const geo: Local["geo"] = (mat, g, tone, shade = 0) =>
    darken(b.add(mat, g.applyMatrix4(frame), { tone: tone ?? b.tone() }), new THREE.Vector3(0, 0, 1).transformDirection(frame), shade);
  const sub = (m: THREE.Matrix4) => local(b, frame.clone().multiply(m), out);
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(frame);
  return { box, geo, sub, at, frame, out };
}
function darken(g: THREE.BufferGeometry, front: THREE.Vector3, shade: number): THREE.BufferGeometry {
  if (!shade) return g;
  const n = g.getAttribute("normal"), c = g.getAttribute("color");
  for (let i = 0; i < n.count; i++) {
    if (n.getX(i) * front.x + n.getY(i) * front.y + n.getZ(i) * front.z < 0.5) c.setXYZ(i, c.getX(i) * shade, c.getY(i) * shade, c.getZ(i) * shade);
  }
  return g;
}
const rotY = (a: number) => new THREE.Matrix4().makeRotationY(a);
const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const FLAT: Tone = [1, 1, 1];
const grey = (r: Random, lo = 0.9, hi = 1.06): Tone => {
  const k = range(r, lo, hi);
  return [k, k, k];
};

const SKIN = 0.3;     // the cast skin over every core: also the depth of every reveal
const SEAM = 0.06;    // joint between panels

/**
 * A profile in the (u, v) plane extruded `depth` along e, placed so that u → z, v → y and the
 * extrusion runs from x = x0 + depth/2 down to x0 − depth/2 (a proper rotation: windings hold).
 */
function sideways(shape: THREE.Shape, depth: number, x0 = 0): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
    .applyMatrix4(new THREE.Matrix4().set(0, 0, -1, x0 + depth / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
}
const shape = (pts: readonly Pair[]) => new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));

// ---------------- skin and openings ----------------
/** The frame of one face of a w×d mass: x along the face (left to right from outside), z out, z = 0 on the core. */
type FaceName = "front" | "back" | "left" | "right";
const FACES: readonly FaceName[] = ["front", "back", "left", "right"];

function skinFace(k: Local, side: FaceName, w: number, d: number): { f: Local; len: number } {
  const faces: Record<FaceName, Triple> = {
    front: [0, d / 2 - SKIN, w], back: [Math.PI, d / 2 - SKIN, w],
    right: [Math.PI / 2, w / 2 - SKIN, d - 2 * SKIN], left: [-Math.PI / 2, w / 2 - SKIN, d - 2 * SKIN],
  };
  const [a, off, len] = faces[side];
  return { f: k.sub(rotY(a).multiply(move(0, 0, off))), len };
}

/**
 * Cuts one opening in a face (face frame). Kinds: `slit` (tall, narrow), `square`, `round`,
 * `portal` (a door in a projecting box frame). y is the sill, or the centre for `round`.
 * Returns the hole [x0, x1, y0, y1] the skin leaves open.
 */
interface OpeningSpec {
  readonly kind?: "slit" | "square" | "round" | "portal";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h?: number;
  readonly lit?: boolean;
  readonly open?: boolean;
  readonly lanterns?: boolean;
  readonly frame?: boolean;
}
type Faces = Partial<Record<FaceName, readonly OpeningSpec[]>>;
/** One face's openings, under a name worked out at run time. */
const on = (side: FaceName, list: readonly OpeningSpec[]): Faces => ({ [side]: list });

function opening(f: Local, M: HouseMaterials, r: Random, o: OpeningSpec): Hole {
  const { x, y, w, h = w, kind = 'slit', lit = r() < 0.7 } = o;
  const glass = lit ? (r() < 0.6 ? M.window : M.windowDim) : M.void;
  if (kind === 'round') {
    const R = w / 2;
    const ring = new THREE.Shape();
    ring.absarc(0, 0, R + 0.35, 0, Math.PI * 2, false);
    ring.holes.push(new THREE.Path().absarc(0, 0, R, 0, Math.PI * 2, true));
    f.geo(M.hewn, new THREE.ExtrudeGeometry(ring, { depth: SKIN + 0.35, bevelEnabled: false, curveSegments: 28 }).translate(x, y, 0));
    f.geo(glass, new THREE.CircleGeometry(R, 28).translate(x, y, 0.02), FLAT);
    return [x - R - 0.35, x + R + 0.35, y - R - 0.35, y + R + 0.35];
  }
  if (kind === 'portal') {
    // the box frame stands out of the skin; the door sits at the back of the reveal
    const fw = 0.5, fd = 0.8, top = y + h;
    for (const s of [-1, 1]) f.box(M.hewn, [fw, h + fw, SKIN + fd], [x + s * (w / 2 + fw / 2), y + (h + fw) / 2, (SKIN + fd) / 2]);
    f.box(M.hewn, [w + 2 * fw, fw, SKIN + fd], [x, top + fw / 2, (SKIN + fd) / 2]);
    if (o.open ?? r() < 0.55) {
      f.box(M.doorway, [w, h, 0.04], [x, y + h / 2, 0.02], { tone: FLAT });
    } else {
      f.box(M.wood, [w, h, 0.1], [x, y + h / 2, 0.05]);
      if (lit) f.box(M.window, [w, 0.12, 0.06], [x, top - 0.06, 0.06], { tone: FLAT });   // light along the head
    }
    // two small lanterns standing on the ground either side of the frame
    if (o.lanterns ?? r() < 0.8) {
      for (const s of [-1, 1]) {
        const lx = x + s * (w / 2 + fw + 0.35);
        f.box(M.hewn, [0.34, 0.5, 0.34], [lx, y + 0.25, SKIN + 0.3]);
        f.box(M.lamp, [0.2, 0.32, 0.2], [lx, y + 0.66, SKIN + 0.3], { tone: FLAT });
        f.box(M.hewn, [0.3, 0.08, 0.3], [lx, y + 0.86, SKIN + 0.3]);
        f.out.lanterns.push(f.at(lx, y + 0.66, SKIN + 0.5));
      }
    }
    f.out.doors.push(f.at(x, y, SKIN + fd + 0.5));
    return [x - w / 2, x + w / 2, y - 0.1, top];
  }
  // slit or square: glass at the back of the reveal; some slits get a thin projecting frame
  f.box(glass, [w, h, 0.04], [x, y + h / 2, 0.02], { tone: FLAT });
  if (o.frame) {
    const t = 0.14;
    for (const s of [-1, 1]) f.box(M.hewn, [t, h + 2 * t, SKIN + 0.22], [x + s * (w / 2 + t / 2), y + h / 2, (SKIN + 0.22) / 2]);
    for (const s of [-1, 1]) f.box(M.hewn, [w + 2 * t, t, SKIN + 0.22], [x, y + h / 2 + s * (h / 2 + t / 2), (SKIN + 0.22) / 2]);
  }
  return [x - w / 2, x + w / 2, y, y + h];
}

/** Keeps the part of polygon `poly` ([x, y] points) where the linear function `fn(x, y)` ≥ 0. */
function clipPoly(poly: readonly Pair[], fn: Clip): Pair[] {
  const out: Pair[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length] as Pair, fa = fn(...a), fb = fn(...b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  });
  return out;
}

/**
 * The skin: panels on a regular grid of `col` × `row`, holes cut through it. The grid breaks only
 * round an opening, within the rows it touches, as formwork would; grid lines that would leave a
 * sliver beside an opening are dropped. `clip`: linear functions (x, y) → ≥ 0 inside, which the
 * panels are cut to (a gable's slopes).
 */
function skin(f: Local, M: HouseMaterials, r: Random, { len, y0, y1, holes, col, row, clip = [] }: { len: number; y0: number; y1: number; holes: readonly Hole[]; col: number; row: number; clip?: readonly Clip[] }): void {
  const n = Math.max(1, Math.round(len / col));
  const grid = Array.from({ length: n - 1 }, (_, i) => -len / 2 + ((i + 1) * len) / n);
  const rows = Array.from({ length: Math.ceil((y1 - y0) / row) }, (_, i) => y0 + (i + 1) * row).filter((v) => v < y1 - 0.3);
  const lines = [...new Set([y0, y1, ...rows, ...holes.flatMap(([, , a, b]) => [a, b]).filter((v) => v > y0 + 0.05 && v < y1 - 0.05)])].sort((a, b) => a - b);
  const panel = (xa: number, xb: number, ya: number, yb: number) => {
    const d = SKIN + (r() < 0.08 ? 0.05 : 0);
    const [x0, x1, v0, v1] = [xa + SEAM / 2, xb - SEAM / 2, ya + SEAM / 2, yb - SEAM / 2];
    const rect: Pair[] = [[x0, v0], [x1, v0], [x1, v1], [x0, v1]];
    if (clip.every((fn) => rect.every((p) => fn(...p) >= 0))) {
      f.box(M.panel, [x1 - x0, v1 - v0, d], [(x0 + x1) / 2, (v0 + v1) / 2, d / 2], { tone: grey(r), shade: 0.3 });
    } else {
      const poly = clip.reduce<Pair[]>(clipPoly, rect);
      if (poly.length >= 3) f.geo(M.panel, new THREE.ExtrudeGeometry(shape(poly), { depth: d, bevelEnabled: false }), grey(r), 0.3);
    }
  };
  // band by band, bottom to top; a cell carries on up through bands split only by an opening's edge
  let open = new Map<string, number>(); // "xa,xb" → bottom of the panel being grown
  for (let i = 0; i < lines.length - 1; i++) {
    const ya = lines[i] as number, yb = lines[i + 1] as number;
    if (yb - ya < 0.02) continue;
    const active = holes.filter(([, , a, b]) => a < yb - 1e-3 && b > ya + 1e-3);
    const edges = active.flatMap(([a, b]) => [a, b]).filter((u) => u > -len / 2 + 0.05 && u < len / 2 - 0.05);
    const xs = [...new Set([-len / 2, len / 2, ...edges, ...grid.filter((u) => edges.every((e) => Math.abs(u - e) > 0.45))])].sort((a, b) => a - b);
    const cells = new Map<string, Pair>();
    for (let j = 0; j < xs.length - 1; j++) {
      const xa = xs[j] as number, xb = xs[j + 1] as number, mid = (xa + xb) / 2;
      if (xb - xa < 0.04 || active.some(([a, b]) => mid > a && mid < b)) continue;
      cells.set(`${xa.toFixed(3)},${xb.toFixed(3)}`, [xa, xb]);
    }
    const rowBreak = i === 0 || rows.some((v) => Math.abs(v - ya) < 1e-6);
    const next = new Map<string, number>();
    for (const key of cells.keys()) next.set(key, !rowBreak && open.has(key) ? (open.get(key) as number) : ya);
    // close the panels that do not carry on
    for (const [key, bottom] of open) {
      if (rowBreak || !cells.has(key)) {
        const [xa, xb] = key.split(',').map(Number) as [number, number];
        panel(xa, xb, bottom, ya);
      }
    }
    open = next;
  }
  for (const [key, bottom] of open) {
    const [xa, xb] = key.split(',').map(Number) as [number, number];
    panel(xa, xb, bottom, lines[lines.length - 1] as number);
  }
}

/**
 * A mass: a w×d×h volume standing on y0 at (x, z), a core under a cast skin, openings per face
 * ({ front, back, left, right }: lists for `opening`), a thin coping on top unless `top: false`.
 */
interface MassOptions {
  readonly x?: number;
  readonly z?: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly y0: number;
  readonly faces?: Faces;
  readonly top?: boolean;
  readonly col?: number;
  readonly row?: number;
}
function mass(k: Local, M: HouseMaterials, r: Random, { x = 0, z = 0, w, d, h, y0, faces = {}, top = true, col = range(r, 1.9, 2.5), row = range(r, 2.4, 3.1) }: MassOptions): Local {
  const m = k.sub(move(x, 0, z));
  m.box(M.core, [w - 2 * SKIN + 0.02, h, d - 2 * SKIN + 0.02], [0, y0 + h / 2, 0]);
  for (const side of FACES) {
    const { f, len } = skinFace(m, side, w, d);
    const holes = (faces[side] ?? []).map((o) => opening(f, M, r, { ...o, y: y0 + o.y }));
    skin(f, M, r, { len, y0, y1: y0 + h, holes, col, row });
  }
  if (top) m.box(M.hewn, [w + 0.1, 0.22, d + 0.1], [0, y0 + h + 0.11, 0], { tone: grey(r, 0.85, 0.95) });
  return m;
}

/** A plain stepped base under the whole house, and a solid flight of steps up to it at `door`. */
function plinth(k: Local, M: HouseMaterials, r: Random, { w, d, P, door = 0, stepW = 3.2, x = 0 }: { w: number; d: number; P: number; door?: number; stepW?: number; x?: number }): void {
  k.box(M.hewn, [w + 1.4, P / 2, d + 1.4], [x, P / 4, 0], { tone: grey(r, 0.8, 0.9) });
  k.box(M.hewn, [w + 0.7, P / 2, d + 0.7], [x, (3 * P) / 4, 0], { tone: grey(r, 0.8, 0.9) });
  const n = Math.max(2, Math.round(P / 0.2)), run = 0.42, z0 = d / 2 + 0.35;
  const pts: Pair[] = [[z0, 0], [z0, P]];
  for (let i = 1; i <= n; i++) pts.push([z0 + i * run, P - ((i - 1) * P) / n], [z0 + i * run, P - (i * P) / n]);
  k.geo(M.hewn, sideways(shape(pts), stepW, door), grey(r, 0.82, 0.92));
}

/**
 * A run of slabs from A = (za, ya) to B = (zb, yb) in the yz plane, `wide` across x at x: cast
 * strips side by side, seams running down the slope, the thick slab edge left showing. `extend`
 * lengthens them past both ends (to close a corner they meet).
 */
function slabs(k: Local, M: HouseMaterials, r: Random, { x = 0, a: from, b: to, wide, T = 0.5, extend = 0 }: { x?: number; a: Pair; b: Pair; wide: number; T?: number; extend?: number }): void {
  const [a, b] = from[0] > to[0] ? [to, from] : [from, to]; // run toward +z, so the box's +y is the upper face
  const dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy) + extend;
  const th = Math.atan2(-dy, dz), ny = Math.cos(th), nz = Math.sin(th);
  const n = Math.max(2, Math.round(wide / range(r, 1.0, 1.35))), sw = wide / n;
  for (let i = 0; i < n; i++) {
    k.box(M.slab, [sw - SEAM, T, len],
      [x - wide / 2 + (i + 0.5) * sw, (a[1] + b[1]) / 2 + ny * T / 2, (a[0] + b[0]) / 2 + nz * T / 2],
      { rx: th, tone: grey(r, 0.86, 1.04), shade: i === 0 || i === n - 1 ? 0.8 : 0.35, top: true });
  }
}

/**
 * A shed: a w×d volume on y0 whose top is one slope, `hf` high at the front (+z) and `hb` at the
 * back. The walls are skinned like any mass, the side walls cut to the slope; the roof is a single
 * run of slabs carried `over` past the front as a thick canopy.
 */
function shed(k: Local, M: HouseMaterials, r: Random, { x = 0, z = 0, w, d, y0, hf, hb, faces = {}, over = 0.8, T = 0.55, col = range(r, 1.9, 2.5), row = range(r, 2.4, 3.1) }: { x?: number; z?: number; w: number; d: number; y0: number; hf: number; hb: number; faces?: Faces; over?: number; T?: number; col?: number; row?: number }): Local {
  const m = k.sub(move(x, 0, z));
  const top = (zz: number) => y0 + hf + ((hb - hf) * (d / 2 - zz)) / d;   // height of the slope over z
  const zf = d / 2 - SKIN, zb = -d / 2 + SKIN;
  m.geo(M.core, sideways(shape([[zb, y0], [zf, y0], [zf, top(zf)], [zb, top(zb)]]), w - 2 * SKIN + 0.02), grey(r));
  // each face's top, as a function of x along the face
  const tops = { left: (u: number) => top(u), right: (u: number) => top(-u) };
  for (const side of FACES) {
    const { f, len } = skinFace(m, side, w, d);
    const holes = (faces[side] ?? []).map((o) => opening(f, M, r, { ...o, y: y0 + o.y }));
    const y1 = side === 'front' ? y0 + hf : side === 'back' ? y0 + hb : y0 + Math.max(hf, hb);
    skin(f, M, r, { len, y0, y1, holes, col, row, clip: side === 'left' || side === 'right' ? [(u, v) => tops[side](u) - v] : [] });
  }
  // the roof: one run of slabs, flush at the back, carried past the front as a canopy
  const s = (hb - hf) / d;
  slabs(m, M, r, { a: [d / 2 + over, y0 + hf - over * s], b: [-d / 2, y0 + hb], wide: w + 0.3, T });
  return m;
}

/**
 * A raking buttress: a solid wedge from a high point (z0, y0) down to the ground at z1, `wide`
 * across x, centred at x; its top is a run of slabs with seams down the slope.
 */
function buttress(k: Local, M: HouseMaterials, r: Random, { x = 0, z0, y0, z1, yb = 0, wide, T = 0.5, toe = true }: { x?: number; z0: number; y0: number; z1: number; yb?: number; wide: number; T?: number; toe?: boolean }): void {
  const dir = Math.sign(z1 - z0);
  k.geo(M.panel, sideways(shape([[z0, yb], [z1, yb], [z0, y0]]), wide - 0.1, x), grey(r));
  slabs(k, M, r, { x, a: [z0, y0], b: [z1, yb], wide, T, extend: T });
  if (toe) k.box(M.hewn, [wide + 0.4, 0.5, 1.2], [x, yb + 0.25, z1 + dir * 0.2], { tone: grey(r, 0.8, 0.9) });
}

/** Tops for a tower: twin fins, a raking cut, or a chimney stub on the coping. */
function fins(k: Local, M: HouseMaterials, r: Random, { x = 0, z = 0, w, d, y, h = range(r, 2.4, 3.8) }: { x?: number; z?: number; w: number; d: number; y: number; h?: number }): void {
  const fw = Math.min(1.3, w * 0.3);
  for (const s of [-1, 1]) {
    k.box(M.panel, [fw, h, d], [x + s * (w / 2 - fw / 2), y + h / 2, z], { tone: grey(r) });
    k.box(M.hewn, [fw + 0.1, 0.2, d + 0.1], [x + s * (w / 2 - fw / 2), y + h + 0.1, z], { tone: grey(r, 0.85, 0.95) });
  }
  k.out.smoke.push(k.at(x, y + 0.6, z));
}
function cut(k: Local, M: HouseMaterials, r: Random, { x = 0, z = 0, w, d, y, rise = range(r, 2.2, 3.4), back = 1 }: { x?: number; z?: number; w: number; d: number; y: number; rise?: number; back?: number }): void {
  // a wedge rising toward the back (or the front), its slope in slabs
  const zb = z - back * d / 2, zf = z + back * d / 2;
  k.box(M.panel, [w - 0.02, 0.25, d], [x, y + 0.125, z], { tone: grey(r) });
  buttress(k, M, r, { x, z0: zb, y0: y + rise, z1: zf, yb: y + 0.25, wide: w + 0.1, T: 0.35, toe: false });
}
function stub(k: Local, M: HouseMaterials, r: Random, { x, z, y, s = 0.8, h = range(r, 1.0, 1.8) }: { x: number; z: number; y: number; s?: number; h?: number }): void {
  k.box(M.panel, [s, h, s], [x, y + h / 2, z], { tone: grey(r) });
  k.box(M.hewn, [s + 0.16, 0.16, s + 0.16], [x, y + h + 0.08, z], { tone: grey(r, 0.85, 0.95) });
  k.out.smoke.push(k.at(x, y + h + 0.2, z));
}

/** A solid stair against a face (face frame): landing at x = at, `top` high, the flight running down toward `dir`. */
function stair(f: Local, M: HouseMaterials, r: Random, { at, dir, top, width = 1.3 }: { at: number; dir: number; top: number; width?: number }): void {
  const n = Math.max(3, Math.round(top / 0.24)), rise = top / n, run = 0.32;
  const sx = (s: number) => at + dir * s;
  const pts: Pair[] = [[sx(-0.8), 0], [sx(-0.8), top], [sx(0.8), top]];
  for (let i = 1; i < n; i++) pts.push([sx(0.8 + (i - 1) * run), top - i * rise], [sx(0.8 + i * run), top - i * rise]);
  pts.push([sx(0.8 + (n - 1) * run), 0]);
  const solid = (p: readonly Pair[], depth: number, z: number) => new THREE.ExtrudeGeometry(shape(p), { depth, bevelEnabled: false }).translate(0, 0, z);
  f.geo(M.hewn, solid(pts, width, SKIN), grey(r, 0.85, 0.95));
  // a solid parapet wall along the outer edge, following the flight
  const end = sx(0.8 + (n - 1) * run);
  f.geo(M.panel, solid([[sx(-0.8), top], [sx(0.8), top], [end, 0], [end, 1.0], [sx(0.8), top + 1.0], [sx(-0.8), top + 1.0]], 0.3, SKIN + width), grey(r));
}

// ---------------- the types ----------------
/** How much ground a built house took. */
interface Footprint {
  readonly w: number;
  readonly d: number;
}

const P = 0.6; // plinth height
const portal = (x = 0, o: Partial<OpeningSpec> = {}): OpeningSpec => ({ kind: 'portal', x, y: 0, w: 1.6, h: 3.0, ...o });
const slit = (x: number, y: number, h = 2.8, w = 0.42, o: Partial<OpeningSpec> = {}): OpeningSpec => ({ kind: 'slit', x, y, w, h, ...o });

/**
 * Ramp hall: one great volume under a single steep slab. Either it falls toward the plaza and
 * shelters the portal under its canopy, or it falls to one side, its tall end facing the plaza.
 * A shaft stands at the high side.
 */
function hall(k: Local, M: HouseMaterials, r: Random): Footprint {
  const sideways_ = r() < 0.75, hi = range(r, 10, 12.5), lo = range(r, 3.6, 4.2);
  if (!sideways_) {
    const w = range(r, 8.6, 9.8), d = range(r, 9.5, 11);
    plinth(k, M, r, { w, d, P });
    shed(k, M, r, { w, d, y0: P, hf: lo, hb: hi, over: 1.2, faces: {
      front: [portal(0), slit(-w * 0.3, 0.6, 2.4, 0.42), slit(w * 0.3, 0.6, 2.4, 0.42)],
      left: [slit(-d * 0.25, 4.5, 3.4, 0.42, { frame: true }), slit(d * 0.15, 1.0, 2.4, 0.42)],
      right: [slit(d * 0.25, 4.5, 3.4, 0.42, { frame: true })],
      back: [slit(0, hi - 4.2, 3.0, 0.5)],
    } });
    const side = r() < 0.5 ? 1 : -1, tw = range(r, 3.0, 3.6), th = hi + range(r, 3.5, 6);
    const t = mass(k, M, r, { x: side * (w / 2 - tw / 2), z: -d / 2 - tw / 2 + 0.2, w: tw, d: tw, h: th, y0: P,
      faces: on(side > 0 ? 'right' : 'left', [slit(0, 4.0, 3.2, 0.38), slit(0, th - 4.2, 2.8, 0.38)]) });
    if (r() < 0.5) fins(t, M, r, { w: tw, d: tw, y: P + th + 0.2 });
    else stub(t, M, r, { x: 0, z: 0, y: P + th + 0.2 });
    return { w: w + 1.4, d: d + tw + 2.6 };
  }
  // falling to one side: build it turned, so its tall end (local left or right) faces the plaza
  const w = range(r, 9.5, 11), d = range(r, 8.6, 9.6), side = r() < 0.5 ? 1 : -1;
  plinth(k, M, r, { w: d, d: w, P, door: -side * d * 0.18 });
  const s = k.sub(rotY(side * Math.PI / 2));
  const face: FaceName = side > 0 ? 'left' : 'right'; // the turned face that looks at the plaza
  const fx = (u: number) => (side > 0 ? u : -u);      // along that face, house-left to house-right
  shed(s, M, r, { w, d, y0: P, hf: lo, hb: hi, over: 1.0, faces: {
    ...on(face, [portal(fx(-d * 0.18)), slit(fx(d * 0.22), 0.8, 3.0, 0.42), slit(fx(-d * 0.3), 5.6, 3.6, 0.42, { frame: true })]),
    front: [slit(-w * 0.25, 0.6, 2.4, 0.42), slit(w * 0.2, 0.6, 2.4, 0.42)],
    back: [slit(-w * 0.2, 4.0, 3.4, 0.42), slit(w * 0.25, hi - 4.0, 3.0, 0.42)],
  } });
  const tw = range(r, 3.0, 3.6), th = hi + range(r, 3.5, 6);
  const t = mass(s, M, r, { x: side * (w / 2 - tw / 2 - 0.2), z: -d / 2 - tw / 2 + 0.2, w: tw, d: tw, h: th, y0: P,
    faces: { back: [slit(0, th - 4.4, 2.8, 0.38)] } });
  if (r() < 0.5) fins(t, M, r, { w: tw, d: tw, y: P + th + 0.2 });
  else cut(t, M, r, { w: tw, d: tw, y: P + th + 0.2 });
  return { w: w + tw + 1.4, d: d + 2.6 };
}

/** Buttressed tower: a tall shaft, a low block beside it, one great slab raking from the shaft to the ground. */
function bastion(k: Local, M: HouseMaterials, r: Random): Footprint {
  const tw = range(r, 4.2, 5.0), td = range(r, 5.0, 5.8), th = range(r, 14, 17.5);
  const bw = range(r, 5.8, 6.8), bd = range(r, 6.2, 7.2), bh = range(r, 5.0, 6.0);
  const side = r() < 0.5 ? 1 : -1;          // which side the shaft stands
  const tx = side * (bw / 2 + 0.1), bx = -side * (tw / 2 + 0.1), tz = -1.6;
  plinth(k, M, r, { w: tw + bw + 0.2, d: bd + 1.0, P, door: bx });
  mass(k, M, r, { x: bx, z: 0.5, w: bw, d: bd, h: bh, y0: P,
    faces: { front: [portal(0), slit(side * -bw * 0.32, 0.9, 2.8)], ...on(side > 0 ? 'left' : 'right', [slit(0, 1.0, 2.8)]) } });
  const t = mass(k, M, r, { x: tx, z: tz, w: tw, d: td, h: th, y0: P,
    faces: { front: [slit(-side * tw * 0.26, bh + 2.2, 3.4, 0.4)], ...on(side > 0 ? 'right' : 'left', [slit(-td * 0.2, 3.0, 3.0, 0.4), slit(td * 0.15, th - 4.5, 3.0, 0.4)]), back: [slit(0, th * 0.5, 3.2, 0.4)] } });
  if (r() < 0.5) cut(t, M, r, { w: tw, d: td, y: P + th + 0.2 });
  else fins(t, M, r, { w: tw, d: td, y: P + th + 0.2 });
  // the great slab: from high on the shaft's outer side down past the front
  const y0 = P + th * range(r, 0.68, 0.78), pitch = range(r, 0.84, 0.94);
  const z0 = tz + td / 2;
  buttress(k, M, r, { x: tx + side * (tw / 2 - 1.25), z0, y0, z1: z0 + (y0 - P) / Math.tan(pitch), yb: P, wide: 2.5 });
  if (r() < 0.7) stub(k, M, r, { x: bx - side * bw * 0.25, z: 0.5 - bd * 0.25, y: P + bh + 0.2 });
  return { w: tw + bw + 1.6, d: Math.max(bd + 2.4, td / 2 - tz + (y0 - P) / Math.tan(pitch) + 2) };
}

/** Tall narrow house: one slender mass, stacked slits, a raking lean-to, a stair to an upper portal, fins on top. */
function tall(k: Local, M: HouseMaterials, r: Random): Footprint {
  const w = range(r, 4.8, 5.6), d = range(r, 6.0, 6.8), h = range(r, 11, 13.5), up = range(r, 3.8, 4.4);
  const lw = range(r, 2.6, 3.2), side = r() < 0.5 ? 1 : -1, lx = side * (w / 2 + lw / 2);
  plinth(k, M, r, { w: w + lw, d, P, x: side * lw / 2, door: -side * w * 0.12, stepW: 2.4 });
  const m = mass(k, M, r, { w, d, h, y0: P, faces: {
    front: [portal(-side * w * 0.12, { lanterns: false }), slit(side * w * 0.3, 4.6, 4.4, 0.4), slit(-side * w * 0.12, h - 3.6, 2.6, 0.4)],
    ...on(side > 0 ? 'left' : 'right', [portal((side > 0 ? 1 : -1) * d * 0.22, { y: up, lanterns: false }), slit(0, h - 4, 3, 0.4)]),
    back: [slit(0, 5.0, 3.0, 0.4)],
  } });
  fins(m, M, r, { w, d, y: P + h + 0.2 });
  // the lean-to, under one slab raking down from the shaft
  mass(k, M, r, { x: lx, z: -0.2, w: lw, d: d * 0.8, h: 3.2, y0: P, top: false, faces: { front: [slit(0, 0.6, 2.2, 0.38)] } });
  const s = k.sub(rotY(side * Math.PI / 2).multiply(move(0.2, 0, 0)));
  buttress(s, M, r, { x: 0, z0: w / 2, y0: P + 6.4, z1: w / 2 + lw + 0.3, yb: P + 3.2, wide: d * 0.8 + 0.4, T: 0.45 });
  // a solid stair up the free side to the upper portal
  const { f } = skinFace(k, side > 0 ? 'left' : 'right', w, d);
  stair(f, M, r, { at: (side > 0 ? 1 : -1) * d * 0.22, dir: side > 0 ? -1 : 1, top: P + up - 0.02 });
  return { w: w + lw + 3.2, d: d + 2.4 };
}

/**
 * Workshop (type C): a long hall under one steep ramp of slabs that leans against a tall block,
 * the block rising clear of the ramp's head. Mostly turned so the ramp falls to one side and the
 * plaza sees it in profile: the tall end wall, the wedge, the thick slab edge against the sky.
 */
function workshop(k: Local, M: HouseMaterials, r: Random): Footprint {
  const w = range(r, 10.5, 12.5), d = range(r, 7.0, 8.0), turned = r() < 0.65, side = r() < 0.5 ? 1 : -1;
  const hf = range(r, 4.2, 4.8), hb = range(r, 9.5, 11), bd = range(r, 3.2, 3.8), bh = hb + range(r, 2.5, 4.5);
  // built along local z (low end +z, block at −z); turned, it lies across the house frame
  plinth(k, M, r, turned ? { w: d + bd, d: w, P, door: side * bd / 2, stepW: 3.4 } : { w, d: d + bd, P, stepW: 4 });
  const s = k.sub((turned ? rotY(side * Math.PI / 2) : new THREE.Matrix4()).multiply(move(0, 0, bd / 2)));
  const plaza: FaceName = turned ? (side > 0 ? 'left' : 'right') : 'front';
  const big = [portal(0, { w: 2.4, h: 3.0 }), slit(-1.9, 0.6, 2.8, 0.5, { frame: true }), slit(1.9, 0.6, 2.8, 0.5, { frame: true })] as const;
  const faces: Faces = turned
    ? { ...on(plaza, big), front: [slit(-w * 0.25, 0.6, 2.8, 0.42), slit(w * 0.25, 0.6, 2.8, 0.42)], ...on(side > 0 ? 'right' : 'left', [{ kind: 'round', x: 0, y: 5.0, w: 1.3 }]) }
    : { front: [big[0], slit(-w * 0.3, 0.6, 2.8, 0.5, { frame: true }), slit(w * 0.3, 0.6, 2.8, 0.5, { frame: true })], left: [slit(-d * 0.1, 3.0, 3.6, 0.42)], right: [{ kind: 'round', x: d * 0.1, y: 5.2, w: 1.3 }] };
  shed(s, M, r, { w, d, y0: P, hf, hb, over: 1.0, faces });
  const b = mass(s, M, r, { z: -d / 2 - bd / 2 + 0.3, w, d: bd, h: bh, y0: P, faces: {
    front: [slit(-w * 0.3, hb + 0.6, 2.4, 0.42), slit(w * 0.3, hb + 0.6, 2.4, 0.42)],
    back: [slit(-w * 0.25, 3.0, 3.6, 0.42), slit(0, 7.0, 3.6, 0.42), slit(w * 0.25, 3.0, 3.6, 0.42)],
    left: [slit(0, bh - 4.4, 3.0, 0.4)], right: [slit(0, 4.0, 3.0, 0.4)],
  } });
  const sx = (r() < 0.5 ? 1 : -1) * (w / 2 - 1.3);
  if (r() < 0.6) fins(b, M, r, { x: sx, w: 2.4, d: bd, y: P + bh + 0.2 });
  else stub(b, M, r, { x: sx, z: 0, y: P + bh + 0.2, s: 1.0 });
  return turned ? { w: d + bd + 1.4, d: w + 2.4 } : { w: w + 1.4, d: d + bd + 2.4 };
}

/** Tower house: a stepped base, a square tower ending in fins, a round window high up, an annex. */
function tower(k: Local, M: HouseMaterials, r: Random): Footprint {
  const w = range(r, 5.6, 6.4), d = range(r, 5.6, 6.4), h = range(r, 13.5, 16);
  const aw = range(r, 3.2, 3.8), ad = d * 0.72, side = r() < 0.5 ? 1 : -1;
  plinth(k, M, r, { w: w + aw, d, P: P + 0.4, x: -side * aw / 2, stepW: 2.6 });
  const y0 = P + 0.4;
  const t = mass(k, M, r, { w, d, h, y0, faces: {
    front: [portal(0), slit(0, 5.2, 3.6, 0.5, { frame: true }), { kind: 'round', x: 0, y: h - 2.4, w: 1.5 }],
    left: [slit(0, 3.0, 3.0, 0.4), slit(0, 8.2, 3.0, 0.4)],
    right: [slit(0, 6.0, 3.4, 0.4)],
    back: [slit(0, 4.0, 3.0, 0.4)],
  } });
  if (r() < 0.6) fins(t, M, r, { w, d, y: y0 + h + 0.2, h: range(r, 3, 4.4) });
  else cut(t, M, r, { w, d, y: y0 + h + 0.2, back: -1 });
  const ah = range(r, 3.8, 4.6);
  const a = mass(k, M, r, { x: -side * (w / 2 + aw / 2), z: (d - ad) / 2 - 0.3, w: aw, d: ad, h: ah, y0: P,
    faces: { front: [slit(0, 0.7, 2.4, 0.42)] } });
  if (r() < 0.6) stub(a, M, r, { x: 0, z: -ad * 0.2, y: P + ah + 0.2 });
  return { w: w + aw + 1.4, d: d + 2.8 };
}

/** Stacked blocks: two or three flat-topped masses stepping up and back, a solid stair to the first terrace. */
function blocks(k: Local, M: HouseMaterials, r: Random): Footprint {
  const w1 = range(r, 7.5, 8.8), d1 = range(r, 6.6, 7.6), h1 = range(r, 4.2, 5.0);
  const w2 = w1 * range(r, 0.6, 0.7), d2 = d1 * range(r, 0.62, 0.72), h2 = range(r, 4.0, 5.0);
  const s = r() < 0.5 ? 1 : -1;
  plinth(k, M, r, { w: w1, d: d1, P, door: s * w1 * 0.18 });
  mass(k, M, r, { w: w1, d: d1, h: h1, y0: P, faces: {
    front: [portal(s * w1 * 0.18), slit(-s * w1 * 0.25, 0.8, 2.8, 0.42), slit(-s * w1 * 0.38, 0.8, 2.8, 0.42)],
    back: [slit(0, 1.0, 2.6)],
  } });
  const x2 = -s * (w1 - w2) / 2 + s * 0.3, z2 = -(d1 - d2) / 2 + 0.2, y2 = P + h1 + 0.22;
  const m2 = mass(k, M, r, { x: x2, z: z2, w: w2, d: d2, h: h2, y0: y2, faces: {
    front: [{ kind: 'round', x: 0, y: h2 * 0.55, w: 1.3 }], ...on(s > 0 ? 'right' : 'left', [slit(0, 0.8, 2.6, 0.4)]),
  } });
  if (r() < 0.65) {
    const w3 = w2 * 0.55, d3 = d2 * 0.6, h3 = range(r, 3.2, 4.4), y3 = y2 + h2 + 0.22;
    const m3 = mass(m2, M, r, { x: -s * (w2 - w3) / 2, z: -(d2 - d3) / 2, w: w3, d: d3, h: h3, y0: y3, faces: { front: [slit(0, 0.6, 2.6, 0.38)] } });
    cut(m3, M, r, { w: w3, d: d3, y: y3 + h3 + 0.2 });
  } else stub(m2, M, r, { x: 0, z: 0, y: y2 + h2 + 0.2 });
  // a parapet round the first terrace, and a stair up to it along the free side
  const { f } = skinFace(k, s > 0 ? 'right' : 'left', w1, d1);
  stair(f, M, r, { at: (s > 0 ? -1 : 1) * (d1 / 2 - 1.1), dir: s > 0 ? 1 : -1, top: P + h1 + 0.2 });
  stub(k, M, r, { x: s * w1 * 0.35, z: d1 * 0.25, y: P + h1 + 0.2, s: 0.7, h: 1.2 });
  return { w: w1 + 3.4, d: d1 + 2.4 };
}

export const HOUSE_TYPES = { hall, bastion, tall, workshop, tower, blocks };
export type HouseType = keyof typeof HOUSE_TYPES;

/**
 * Builds one house into the Builder `b`, in `frame` (origin on the ground at its centre, +z to the plaza).
 * `out` collects { smoke, lanterns, doors } as world points. Returns the footprint { w, d }.
 */
export function buildHouse(b: Builder, M: HouseMaterials, frame: THREE.Matrix4, type: HouseType, out: Out): Footprint {
  return HOUSE_TYPES[type](local(b, frame, out), M, b.r);
}

/** Rough footprint [w, d] of each type, for laying out a street before building. */
export const FOOTPRINT: Readonly<Record<HouseType, Pair>> = { hall: [13, 14], bastion: [13, 14], tall: [11, 9], workshop: [12.4, 13.4], tower: [11, 9.2], blocks: [12, 9.8] };
