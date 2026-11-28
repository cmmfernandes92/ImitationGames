import * as THREE from "three";
import { M, FOLIAGE_VARIANTS } from "./nature-materials.ts";
import { range, pick, type Random } from "./rng.ts";

/** One piece of a tree: a shared geometry and where it goes. */
interface Part { readonly geo: THREE.BufferGeometry; readonly m: THREE.Matrix4 }
interface TreeParts { readonly foliage: Part[]; readonly wood: Part[] }
export type TreeKind = "spruce" | "fir" | "pine" | "bare" | "young" | "sapling" | "scrub" | "deadwood";
/** How likely each kind is, relative to the others. */
type Weights = Partial<Record<TreeKind, number>>;

/* ------------------------------------------------------------------ *
 * Forest. Four species with distinct silhouettes, each baked into ONE
 * foliage mesh + ONE trunk mesh per tree (merged geometry), so a tree
 * of 16 whorls costs the same as a tree of 3.
 *
 *  spruce — irregular, drooping skirts, ragged crown          (classic)
 *  fir    — dense narrow column, many tight skirts, sharp spire
 *  pine   — tall bare trunk, flat umbrella crown of lumpy pads
 *  bare   — leafless deciduous, recursive branching
 *
 * All source geometry is vertex-jittered so nothing reads as a clean
 * cone or sphere; several jittered variants are shared across trees.
 * ------------------------------------------------------------------ */

const _v = new THREE.Vector3();
const _n = new THREE.Matrix3();

/** Concatenate geometries under per-part matrices into one non-indexed buffer. */
function merge(parts: readonly Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const { geo, m } of parts) {
    const p = geo.getAttribute('position'), no = geo.getAttribute('normal'), u = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    _n.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(no, i).applyMatrix3(_n).normalize(); nor.push(_v.x, _v.y, _v.z);
      if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

const gr = (() => { let s = 20240917; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

/** Drooping branch whorl: open cone whose rim sags unevenly and whose waist pulls in. */
function skirtGeo(r: Random): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1, 1, 7, 2, true);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rad = Math.hypot(x, z);
    if (rad < 1e-4) continue;
    let k: number, dy = 0;
    if (y < -0.25) { k = range(r, 0.7, 1.25); dy = -range(r, 0, 0.45); }   // rim: ragged + sagging
    else { k = range(r, 0.55, 0.8); dy = -range(r, 0.02, 0.12); }           // waist: concave
    p.setXYZ(i, x * k, y + dy, z * k);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}
/** Lumpy pad for pine crowns and scrub. */
function lumpGeo(r: Random, flat = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 7, 5);   // indexed → jitter keeps it watertight
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i).multiplyScalar(range(r, 0.72, 1.28));
    p.setXYZ(i, _v.x, _v.y * flat, _v.z);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}
const SKIRTS = Array.from({ length: 6 }, () => skirtGeo(gr));
const LUMPS  = Array.from({ length: 4 }, () => lumpGeo(gr, 0.55));
const BLOBS  = Array.from({ length: 4 }, () => lumpGeo(gr, 0.8));
const STEM   = new THREE.CylinderGeometry(0.6, 1, 1, 5).toNonIndexed();  // unit branch: rBottom 1, rTop 0.6

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
/** Matrix placing a branch from `a` along `dir` for `len`, radius rb→rt. */
function stemMatrix(a: THREE.Vector3, dir: THREE.Vector3, len: number, rb: number): THREE.Matrix4 {
  _q.setFromUnitVectors(UP, dir);
  _p.copy(a).addScaledVector(dir, len / 2);
  _s.set(rb, len, rb);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
function tierMatrix(y: number, sx: number, sy: number, sz: number, rotY: number, tiltX: number, tiltZ: number, ox = 0, oz = 0): THREE.Matrix4 {
  const e = new THREE.Euler(tiltX, rotY, tiltZ);
  return new THREE.Matrix4().compose(new THREE.Vector3(ox, y, oz), _q.setFromEuler(e), _s.set(sx, sy, sz));
}

/* ---------------- species builders: return {foliage:[parts], wood:[parts]} ---------------- */

// Spruce / fir share the whorl stack; parameters make the silhouette.
function conifer(r: Random, { h, w, tiers, taper, sag, gap, spire, lean }: { h: number; w: number; tiers: number; taper: number; sag: number; gap: number; spire: number; lean: { x: number; z: number } }): TreeParts {
  const foliage: Part[] = [], wood: Part[] = [];
  const dir = new THREE.Vector3(lean.x, 1, lean.z).normalize();
  const trunkLen = h * 0.92;
  wood.push({ geo: STEM, m: stemMatrix(new THREE.Vector3(0, -0.6, 0), dir, trunkLen + 0.6, w * 0.09) });
  const start = h * range(r, 0.08, 0.16);
  const span = h - start;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    // radius: broad base, tightening toward top with per-whorl unevenness
    const tw = w * (1 - f * taper) * range(r, 0.8, 1.15) + (f > 0.85 ? 0 : 0.05);
    const th = span / tiers * gap * range(r, 0.9, 1.25);
    const y = start + span * f + th * 0.35;
    // whorl centre follows the leaning trunk
    const ox = dir.x * y / dir.y, oz = dir.z * y / dir.y;
    foliage.push({
      geo: pick(r, SKIRTS),
      m: tierMatrix(y, tw, th, tw * range(r, 0.85, 1.15), r() * Math.PI * 2,
        (r() - 0.5) * sag, (r() - 0.5) * sag, ox + (r() - 0.5) * tw * 0.25, oz + (r() - 0.5) * tw * 0.25),
    });
  }
  // spire: a slender skirt poking out of the top
  const ty = h + spire * 0.35;
  foliage.push({ geo: pick(r, SKIRTS), m: tierMatrix(ty, w * 0.22, spire, w * 0.22, r() * 3, 0, 0, dir.x * ty / dir.y, dir.z * ty / dir.y) });
  return { foliage, wood };
}

function spruce(r: Random): TreeParts {
  const h = range(r, 14, 22), w = range(r, 2.4, 3.4);
  return conifer(r, { h, w, tiers: Math.round(range(r, 7, 10)), taper: 0.78, sag: 0.22, gap: 1.7, spire: h * 0.16, lean: { x: (r() - 0.5) * 0.08, z: (r() - 0.5) * 0.08 } });
}
function fir(r: Random): TreeParts {
  const h = range(r, 17, 27), w = range(r, 1.6, 2.3);
  return conifer(r, { h, w, tiers: Math.round(range(r, 13, 17)), taper: 0.62, sag: 0.1, gap: 1.35, spire: h * 0.12, lean: { x: (r() - 0.5) * 0.03, z: (r() - 0.5) * 0.03 } });
}
function youngSpruce(r: Random): TreeParts {
  const h = range(r, 5, 9), w = range(r, 1.6, 2.4);
  return conifer(r, { h, w, tiers: Math.round(range(r, 4, 6)), taper: 0.6, sag: 0.3, gap: 1.8, spire: h * 0.18, lean: { x: (r() - 0.5) * 0.12, z: (r() - 0.5) * 0.12 } });
}
function sapling(r: Random): TreeParts {
  const h = range(r, 2.6, 4.8), w = range(r, 1.0, 1.6);
  return conifer(r, { h, w, tiers: 3, taper: 0.55, sag: 0.35, gap: 1.9, spire: h * 0.2, lean: { x: (r() - 0.5) * 0.15, z: (r() - 0.5) * 0.15 } });
}

// Scots pine: long bare trunk with a kink, umbrella crown of flat pads on short limbs.
function pine(r: Random): TreeParts {
  const foliage: Part[] = [], wood: Part[] = [];
  const h = range(r, 16, 24), w = range(r, 3.2, 5);
  const kinkY = h * range(r, 0.45, 0.65);
  const d1 = new THREE.Vector3((r() - 0.5) * 0.1, 1, (r() - 0.5) * 0.1).normalize();
  const top1 = new THREE.Vector3(0, -0.6, 0).addScaledVector(d1, kinkY + 0.6);
  wood.push({ geo: STEM, m: stemMatrix(new THREE.Vector3(0, -0.6, 0), d1, kinkY + 0.6, w * 0.075) });
  const d2 = new THREE.Vector3(d1.x + (r() - 0.5) * 0.25, 1, d1.z + (r() - 0.5) * 0.25).normalize();
  const upper = h - kinkY;
  wood.push({ geo: STEM, m: stemMatrix(top1, d2, upper, w * 0.05) });
  const crown = top1.clone().addScaledVector(d2, upper * 0.72);
  // limbs radiating from the upper trunk, each ending in a pad
  const limbs = Math.round(range(r, 4, 6));
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + r() * 0.8;
    const ldir = new THREE.Vector3(Math.cos(a), range(r, 0.15, 0.6), Math.sin(a)).normalize();
    const llen = w * range(r, 0.45, 0.8);
    const base = top1.clone().addScaledVector(d2, upper * range(r, 0.45, 0.9));
    wood.push({ geo: STEM, m: stemMatrix(base, ldir, llen, w * 0.028) });
    const end = base.clone().addScaledVector(ldir, llen);
    const s = w * range(r, 0.38, 0.6);
    foliage.push({ geo: pick(r, LUMPS), m: tierMatrix(end.y + s * 0.2, s, s * range(r, 0.5, 0.75), s * range(r, 0.8, 1.2), r() * 6, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3, end.x, end.z) });
  }
  // cap pad on top
  const s = w * range(r, 0.45, 0.65);
  foliage.push({ geo: pick(r, LUMPS), m: tierMatrix(crown.y + upper * 0.15, s, s * 0.6, s, r() * 6, 0, 0, crown.x, crown.z) });
  return { foliage, wood };
}

// Bare deciduous: recursive forking branches, slightly gnarled.
function bare(r: Random, scale = 1): TreeParts {
  const wood: Part[] = [];
  const h = range(r, 9, 14) * scale;
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number): void => {
    wood.push({ geo: STEM, m: stemMatrix(a, dir, len, rad) });
    if (depth === 0 || rad < 0.03) return;
    const end = a.clone().addScaledVector(dir, len);
    const kids = depth >= 3 ? 2 : Math.round(range(r, 2, 3));
    for (let i = 0; i < kids; i++) {
      const spread = range(r, 0.35, 0.8);
      const ax = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      const nd = dir.clone().applyAxisAngle(ax, spread);
      nd.y = Math.abs(nd.y) * range(r, 0.6, 1.1) + 0.15; nd.normalize();
      grow(end, nd, len * range(r, 0.55, 0.75), rad * range(r, 0.55, 0.7), depth - 1);
    }
  };
  const d0 = new THREE.Vector3((r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15).normalize();
  grow(new THREE.Vector3(0, -0.6, 0), d0, h * 0.42, 0.22 * scale + 0.1, 4);
  return { foliage: [], wood };
}

function scrub(r: Random): TreeParts {
  const foliage: Part[] = [];
  const w = range(r, 1.6, 2.8), h = range(r, 1.2, 2.4);
  const n = Math.round(range(r, 3, 5));
  for (let i = 0; i < n; i++) {
    const s = w * range(r, 0.4, 0.7);
    foliage.push({ geo: pick(r, BLOBS), m: tierMatrix(h * range(r, 0.2, 0.55), s, s * range(r, 0.6, 0.9), s * range(r, 0.8, 1.2), r() * 6, (r() - 0.5) * 0.6, (r() - 0.5) * 0.6, (r() - 0.5) * w * 0.6, (r() - 0.5) * w * 0.6) });
  }
  return { foliage, wood: [] };
}

const SPECIES: Readonly<Record<TreeKind, (r: Random) => TreeParts>> = { spruce, fir, pine, bare, young: youngSpruce, sapling, scrub, deadwood: (r) => bare(r, 0.45) };
export const TREE_KINDS = Object.keys(SPECIES) as TreeKind[];

export function makeTree(r: Random, kind: TreeKind = 'spruce'): THREE.Group {
  const build = SPECIES[kind];
  const { foliage, wood } = build(r);
  const g = new THREE.Group();
  g.name = `tree-${kind}`;
  if (foliage.length) {
    const mat = pick(r, FOLIAGE_VARIANTS);
    const m = new THREE.Mesh(merge(foliage), mat); m.name = 'foliage'; g.add(m);
  }
  if (wood.length) {
    const m = new THREE.Mesh(merge(wood), M.trunk); m.name = 'wood'; g.add(m);
  }
  g.rotation.y = r() * Math.PI * 2;
  return g;
}

/**
 * Forest ring. Species are chosen by weights that drift with compass angle,
 * so the treeline forms stands (a pine-heavy slope, a dark fir wall, a
 * pocket of dead oaks) instead of an even salt-and-pepper mix.
 */
export function makeForest(r: Random, {
  inner = 42, outer = 155, count = 380,
  understoryInner = 30, understory = 420,
  canopyMix = null, understoryMix = null,   // (angle) → {species: weight}; null = default stands
}: {
  inner?: number; outer?: number; count?: number; understoryInner?: number; understory?: number;
  canopyMix?: ((a: number) => Weights) | null; understoryMix?: ((a: number) => Weights) | null;
} = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'forest';
  const phase = r() * 6.28;
  const canopyWeights = (a: number): Weights => ({
    spruce: 0.55,
    fir:    0.25 + 0.55 * Math.max(0, Math.sin(a * 2 + phase)),
    bare:   0.2 + 0.7 * Math.max(0, Math.sin(a * 1.5 + phase + 2.4)) + 0.25 * Math.max(0, Math.sin(a * 3 + phase + 4.1)),
  });
  const understoryWeights = (a: number): Weights => ({
    young: 0.5, sapling: 0.35, scrub: 0.45,
    deadwood: 0.1 + 0.35 * Math.max(0, Math.sin(a * 1.5 + phase + 2.4)),
  });
  const weighted = (w: Weights): TreeKind => {
    const kinds = Object.keys(w) as TreeKind[];
    let t = 0;
    for (const k of kinds) t += w[k] ?? 0;
    let x = r() * t;
    for (const k of kinds) { x -= w[k] ?? 0; if (x <= 0) return k; }
    return kinds[0] as TreeKind;
  };
  // Every tree stays unique, but the forest is static, so trees are baked into
  // one mesh per (compass sector, material): ~40 meshes instead of one or two per tree.
  // Sectors keep frustum culling useful for the slices behind the camera.
  const SECTORS = 8;
  const buckets = Array.from({ length: SECTORS }, () => new Map<THREE.Material, Part[]>());   // material → parts
  const scatter = (weightsAt: (a: number) => Weights, n: number, rIn: number, rOut: number, scaleRange: readonly [number, number]): void => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(range(r, rIn * rIn, rOut * rOut));
      const t = makeTree(r, weighted(weightsAt(a)));
      t.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      t.scale.setScalar(range(r, ...scaleRange));
      t.updateMatrix();
      const bucket = buckets[Math.min(SECTORS - 1, Math.floor((a / (Math.PI * 2)) * SECTORS))] as Map<THREE.Material, Part[]>;
      for (const part of t.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
        const list = bucket.get(part.material) ?? [];
        list.push({ geo: part.geometry, m: t.matrix });
        bucket.set(part.material, list);
      }
    }
  };
  scatter(canopyMix ?? canopyWeights, count, inner, outer, [0.8, 1.25]);
  scatter(understoryMix ?? understoryWeights, understory, understoryInner, outer, [0.85, 1.3]);
  buckets.forEach((bucket, s) => {
    for (const [mat, parts] of bucket) {
      const m = new THREE.Mesh(merge(parts), mat);
      m.name = `forest-${s}-${mat.name}`;
      g.add(m);
      for (const { geo } of parts) geo.dispose();
    }
  });
  return g;
}
