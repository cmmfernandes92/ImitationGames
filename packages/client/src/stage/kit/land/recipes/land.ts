import * as THREE from "three";
import type { Rgb } from "./noise.ts";

/**
 * The land of one cell of ground: a lattice raised to a height at every point, and painted for the earth
 * (`earth.ts`), which shows two surfaces and the break between them.
 */

/** A flat lattice of points cut into triangles: what land and water are built on. */
export interface Lattice {
  /** How many points. */
  readonly count: number;
  /** Where each point is, metres (x east, z south). */
  readonly x: Float32Array;
  readonly z: Float32Array;
  /** How far each point is from the lattice's edge, metres (0 on it). */
  readonly inset: Float32Array;
  /** Three points each, wound to face up. */
  readonly triangles: Uint32Array;
}

/** A point being painted: where it is, how far it faces the sky (`up`: 1 flat, 0 a cliff), which way it leans, and its inset (Infinity where none is known). */
export interface PaintPoint { x: number; y: number; z: number; up: number; nx: number; nz: number; inset: number }

/** What a painter fills in: what the ground is made of (`base`), what lies on it (`over`: moss, snow, a crust), and how much of that lies there (`mix`, 0–1). Colours linear. */
export interface PaintOut { base: Rgb; over: Rgb; mix: number }

/** Fills `out` for the point `at`. The painter may replace `out.base` and `out.over` with arrays of its own. */
export type Painter = (out: PaintOut, at: Readonly<PaintPoint>) => void;

/** A plain three-float, unnormalised, non-interleaved attribute, read straight from its array. */
function plainArray(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): ArrayLike<number> | null {
  return a instanceof THREE.BufferAttribute && !a.normalized && a.itemSize === 3 ? a.array : null;
}

/** Paints any geometry that is to wear the earth (a rock): sets `color`, `aOver` and `aMix`. `inset`: per point, if known. */
export function paintGeometry(geometry: THREE.BufferGeometry, paint: Painter, inset: Float32Array | null = null): THREE.BufferGeometry {
  const pos = geometry.getAttribute("position"), nor = geometry.getAttribute("normal"), n = pos.count;
  const base = new Float32Array(n * 3), over = new Float32Array(n * 3), mix = new Float32Array(n);
  const out: PaintOut = { base: [0, 0, 0], over: [0, 0, 0], mix: 0 }, at: PaintPoint = { x: 0, y: 0, z: 0, up: 1, nx: 0, nz: 0, inset: 0 };
  // (read straight from the arrays where they are plain ones, as nearly always: the accessors cost more than the reading)
  const P = plainArray(pos), N = plainArray(nor);
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    if (P) { at.x = P[i3] as number; at.y = P[i3 + 1] as number; at.z = P[i3 + 2] as number; } else { at.x = pos.getX(i); at.y = pos.getY(i); at.z = pos.getZ(i); }
    if (N) { at.up = N[i3 + 1] as number; at.nx = N[i3] as number; at.nz = N[i3 + 2] as number; } else { at.up = nor.getY(i); at.nx = nor.getX(i); at.nz = nor.getZ(i); }
    at.inset = inset ? (inset[i] as number) : Infinity;
    out.mix = 0;
    paint(out, at);
    const b = out.base, o = out.over;
    base[i3] = b[0]; base[i3 + 1] = b[1]; base[i3 + 2] = b[2];
    over[i3] = o[0]; over[i3 + 1] = o[1]; over[i3 + 2] = o[2];
    mix[i] = Math.min(1, Math.max(0, out.mix));
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(base, 3));
  geometry.setAttribute("aOver", new THREE.BufferAttribute(over, 3));
  geometry.setAttribute("aMix", new THREE.BufferAttribute(mix, 1));
  return geometry;
}

/** What a land is built from: its lattice, its height and how it is painted. */
export interface LandOptions {
  readonly lattice: Lattice;
  /** The ground's height at (x, z), metres. */
  readonly heightAt: (x: number, z: number) => number;
  readonly paint: Painter;
  readonly material: THREE.Material;
  readonly name?: string;
}

/** The land's mesh, and its height at every lattice point. */
export function makeLand({ lattice, heightAt, paint, material, name = "land" }: LandOptions): { mesh: THREE.Mesh; heights: Float32Array; dispose(): void } {
  const { count, x, z, inset, triangles } = lattice;
  const position = new Float32Array(count * 3), heights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const xi = x[i] as number, zi = z[i] as number;
    heights[i] = heightAt(xi, zi);
    position[i * 3] = xi; position[i * 3 + 1] = heights[i] as number; position[i * 3 + 2] = zi;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(new THREE.BufferAttribute(triangles, 1));
  geometry.computeVertexNormals();
  paintGeometry(geometry, paint, inset);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, heights, dispose() { geometry.dispose(); } };
}
