import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import type { BoardHex } from "../../board/geometry.ts";
import type { ArenaField } from "./field/types.ts";

/**
 * Half-metre obstacle height plan and per-sector bounding-box mesh raycaster used by `makeArenaWorld`.
 */

interface MeshPiece {
  readonly box: THREE.Box3;
  readonly mesh: THREE.Mesh;
  readonly matrix: THREE.Matrix4 | null;
  readonly land: boolean;
}

/** Spatial scenery plan and sight-line occlusion queries for the arena field. */
export interface SceneryPlan {
  readonly planned: number;
  warm(): void;
  inScenery(p: THREE.Vector3, margin?: number): boolean;
  sceneryTop(p: THREE.Vector3): number;
  crosses(a: THREE.Vector3, b: THREE.Vector3, spare?: number): boolean;
  near(p: THREE.Vector3, dir: THREE.Vector3, metres: number): boolean;
  under(a: THREE.Vector3, b: THREE.Vector3): boolean;
  throughSectors(a: THREE.Vector3, b: THREE.Vector3, spare: number, noLand: boolean): boolean;
  hidden(p: THREE.Vector3, target: THREE.Vector3): boolean;
}

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const SMALL = 0.35;
const LAND = /-land\b/;
const CELL = 0.5;
const THIN = 0.06;
const SPLIT = 2.0;
const FLAT = 0.2;
const SIDE = 0.35;

/** Builds the lazy half-metre scenery plan and sector piece raycaster for `field` inside radius `dome` (metres). */
export function makeSceneryPlan(field: ArenaField, dome: number): SceneryPlan {
  const ray = new THREE.Raycaster();
  const _way = V();
  const _hits: THREE.Intersection[] = [];
  const _pt = V();
  const _m = new THREE.Matrix4();
  const _one = new THREE.Mesh();

  const ringOf = (q: THREE.Vector3): BoardHex | null => {
    const k = field.hexAt(q.x, q.z);
    return k ? (field.hexes.find((h) => h.key === k) ?? null) : null;
  };
  const sectorsOf = (...ps: THREE.Vector3[]): Set<SectorId> => {
    const out = new Set<SectorId>();
    for (const q of ps) {
      const s = ringOf(q)?.sector;
      if (s) out.add(s);
    }
    return out;
  };

  const pieces = new Map<SectorId, MeshPiece[]>();
  function piecesOf(id: SectorId): MeshPiece[] {
    const cached = pieces.get(id);
    if (cached) return cached;
    const list: MeshPiece[] = [];
    const sector = field.sectors.get(id);
    if (!sector) {
      pieces.set(id, list);
      return list;
    }
    const group = sector.group;
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible || !o.geometry) return;
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
      const g = o.geometry.boundingBox;
      if (!g) return;
      if (o instanceof THREE.InstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, _m);
          _m.premultiply(o.matrixWorld);
          const box = g.clone().applyMatrix4(_m);
          const size = box.getSize(_pt);
          if (Math.max(size.x, size.y, size.z) >= SMALL) list.push({ box, mesh: o, matrix: _m.clone(), land: LAND.test(o.name) });
        }
      } else {
        const box = g.clone().applyMatrix4(o.matrixWorld);
        const size = box.getSize(_pt);
        if (Math.max(size.x, size.y, size.z) >= SMALL) list.push({ box, mesh: o, matrix: null, land: LAND.test(o.name) });
      }
    });
    pieces.set(id, list);
    return list;
  }

  function meets(sectors: ReadonlySet<SectorId>, rough = false, noLand = false): boolean {
    for (const id of sectors) {
      for (const piece of piecesOf(id)) {
        if (noLand && piece.land) continue;
        const at = ray.ray.intersectBox(piece.box, _pt);
        if (!at || at.distanceTo(ray.ray.origin) > ray.far) continue;
        if (rough) return true;
        _hits.length = 0;
        if (piece.matrix) {
          _one.geometry = piece.mesh.geometry;
          _one.material = piece.mesh.material;
          _one.matrixWorld.copy(piece.matrix);
          _one.raycast(ray, _hits);
        } else {
          piece.mesh.raycast(ray, _hits);
        }
        if (_hits.length) return true;
      }
    }
    return false;
  }

  const through = (p: THREE.Vector3, q: THREE.Vector3, sectors: ReadonlySet<SectorId>, spare = 0.7, noLand = false): boolean => {
    const d = _way.copy(q).sub(p).length();
    ray.set(p, _way.normalize());
    ray.near = 0;
    ray.far = Math.max(0.1, d - spare);
    return meets(sectors, false, noLand);
  };

  const under = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const L = Math.hypot(dx, dy, dz);
    for (let d = 0.5; d < L - 0.5; d += 0.5) {
      const k = d / L;
      if (a.y + dy * k < field.heightAt(a.x + dx * k, a.z + dz * k) + 0.04) return true;
    }
    return false;
  };

  function hidden(p: THREE.Vector3, target: THREE.Vector3): boolean {
    if (![p, target].some((q) => (ringOf(q)?.ring ?? 0) > 1)) return false;
    const aside = V(target.z - p.z, 0, p.x - target.x).normalize();
    const at = [
      target,
      target.clone().addScaledVector(aside, 0.8),
      target.clone().addScaledVector(aside, -0.8),
      target.clone().setY(target.y + 0.5),
    ];
    const sectors = sectorsOf(p, target);
    return at.filter((q) => through(p, q, sectors)).length > 1;
  }

  const HALF = Math.ceil((dome + 6) / CELL);
  const WIDE = HALF * 2;
  const low = new Float32Array(WIDE * WIDE).fill(-Infinity);
  const hang = new Float32Array(WIDE * WIDE).fill(Infinity);
  const over = new Float32Array(WIDE * WIDE).fill(-Infinity);
  const floor = new Float32Array(WIDE * WIDE).fill(NaN);
  const cellAt = (x: number, z: number): number => {
    const i = Math.floor(x / CELL) + HALF;
    const j = Math.floor(z / CELL) + HALF;
    return i < 0 || j < 0 || i >= WIDE || j >= WIDE ? -1 : j * WIDE + i;
  };
  let drawn = false;
  let drawnIn = 0;

  function draw(mesh: THREE.Mesh): void {
    const g = mesh.geometry;
    const at = g.attributes.position;
    const index = g.index?.array ?? null;
    const m = mesh.matrixWorld.elements;
    if (!at || at instanceof THREE.InterleavedBufferAttribute) return;
    const a = at.array;
    const n = index ? index.length : at.count;
    const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let t = 0; t + 2 < n; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = (index ? index[t + k]! : t + k) * 3;
        const x = a[i]!;
        const y = a[i + 1]!;
        const z = a[i + 2]!;
        P[k * 3] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
        P[k * 3 + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
        P[k * 3 + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
      }
      const ux = P[3]! - P[0]!;
      const uy = P[4]! - P[1]!;
      const uz = P[5]! - P[2]!;
      const vx = P[6]! - P[0]!;
      const vy = P[7]! - P[1]!;
      const vz = P[8]! - P[2]!;
      const long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2));
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      if (long < 1e-4 || Math.sqrt(cx * cx + cy * cy + cz * cz) / long < THIN) continue;
      const steps = Math.min(16, Math.max(1, Math.ceil(long / 0.3)));
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          const u = i / steps;
          const v = j / steps;
          const x = P[0]! + ux * u + vx * v;
          const y = P[1]! + uy * u + vy * v;
          const z = P[2]! + uz * u + vz * v;
          const c = cellAt(x, z);
          if (c < 0) continue;
          if (floor[c] !== floor[c]) floor[c] = field.heightAt((Math.floor(x / CELL) + 0.5) * CELL, (Math.floor(z / CELL) + 0.5) * CELL);
          const h = y - floor[c]!;
          if (h < FLAT) continue;
          if (h < SPLIT) {
            if (y > low[c]!) low[c] = y;
          } else {
            if (y < hang[c]!) hang[c] = y;
            if (y > over[c]!) over[c] = y;
          }
        }
      }
    }
  }

  function plan(): void {
    if (drawn) return;
    drawn = true;
    const from = performance.now();
    const all = (group: THREE.Object3D, skip: RegExp | null): void => {
      group.updateMatrixWorld(true);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.visible && o.geometry && !(o instanceof THREE.InstancedMesh) && !(skip && skip.test(o.name))) draw(o);
      });
    };
    for (const sector of field.sectors.values()) all(sector.group, LAND);
    all(field.cornucopia.group, null);
    drawnIn = Math.round(performance.now() - from);
  }

  const inSquare = (x: number, y: number, z: number, margin: number): boolean => {
    if (!drawn) plan();
    const c = cellAt(x, z);
    return c >= 0 && (y < low[c]! + margin || (y > hang[c]! - margin && y < over[c]! + margin));
  };

  const inScenery = (p: THREE.Vector3, margin = 0.3): boolean =>
    inSquare(p.x, p.y, p.z, margin) ||
    inSquare(p.x + SIDE, p.y, p.z, margin) ||
    inSquare(p.x - SIDE, p.y, p.z, margin) ||
    inSquare(p.x, p.y, p.z + SIDE, margin) ||
    inSquare(p.x, p.y, p.z - SIDE, margin);

  const sceneryTop = (p: THREE.Vector3): number => {
    if (!drawn) plan();
    let top = -Infinity;
    for (const [dx, dz] of [
      [0, 0],
      [SIDE, 0],
      [-SIDE, 0],
      [0, SIDE],
      [0, -SIDE],
    ] as const) {
      const c = cellAt(p.x + dx, p.z + dz);
      if (c >= 0) {
        top = Math.max(
          top,
          p.y < low[c]! + 0.3 ? low[c]! : -Infinity,
          p.y > hang[c]! - 0.3 && p.y < over[c]! + 0.3 ? over[c]! : -Infinity,
        );
      }
    }
    return top;
  };

  function crosses(a: THREE.Vector3, b: THREE.Vector3, spare = 0.8): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const L = Math.hypot(dx, dy, dz);
    for (let d = 0.35; d < L - spare; d += 0.3) {
      const k = d / L;
      if (inSquare(a.x + dx * k, a.y + dy * k, a.z + dz * k, -0.12)) return true;
    }
    return false;
  }

  return {
    get planned() {
      return drawnIn;
    },
    warm() {
      for (const id of field.sectors.keys()) piecesOf(id);
      plan();
    },
    inScenery,
    sceneryTop,
    crosses,
    near(p, dir, metres) {
      for (let d = 0.3; d <= metres; d += 0.25) {
        if (inSquare(p.x + dir.x * d, p.y + dir.y * d, p.z + dir.z * d, 0.05)) return true;
      }
      return false;
    },
    under,
    throughSectors(a, b, spare, noLand) {
      if (![a, b].some((q) => (ringOf(q)?.ring ?? 0) > 1)) return false;
      return through(a, b, sectorsOf(a, b), spare, noLand);
    },
    hidden,
  };
}
