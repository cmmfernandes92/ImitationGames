import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { whereIs } from "./slots.ts";

/**
 * Single-hex prop collector grouped by slot/corner and material, so everything in a taken slot can be hidden
 * together and props sharing one material merge into one draw call.
 */

/** Rendering layer for props collected across a sector. */
export type PlotLayer = "major" | "minor";

export interface StandOptions {
  readonly at?: readonly [number, number, number];
  /** Yaw in radians (YXZ Euler). */
  readonly turn?: number;
  /** Pitch and roll `[x, z]` in radians. */
  readonly lean?: readonly [number, number];
  /** Uniform scale or `[x, y, z]` scale tuple. */
  readonly scale?: number | readonly [number, number, number];
}

export interface HexPlots {
  readonly group: THREE.Group;
  add(x: number, z: number, material: THREE.Material, geometry: THREE.BufferGeometry, options?: { readonly shadow?: boolean }): boolean;
  build(): THREE.Group;
  setTaken(slots: readonly number[]): void;
  dispose(): void;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Returns a cloned copy of `geometry` positioned, turned, leaned, and scaled into place. */
export function stand(
  geometry: THREE.BufferGeometry,
  { at = [0, 0, 0], turn = 0, lean = [0, 0], scale = 1 }: StandOptions = {},
): THREE.BufferGeometry {
  _e.set(lean[0], turn, lean[1], "YXZ");
  if (typeof scale === "number") _s.set(scale, scale, scale);
  else _s.set(scale[0], scale[1], scale[2]);
  return geometry.clone().applyMatrix4(_m.compose(_p.set(at[0], at[1], at[2]), _q.setFromEuler(_e), _s));
}

/** Creates a single-hex plot collector for a hex of circumradius `size` (metres). */
export function makePlots(size: number): HexPlots {
  const group = new THREE.Group();
  group.name = "hex-plots";
  const bins = new Map<string, Map<THREE.Material, { list: THREE.BufferGeometry[]; shadow: boolean }>>();
  const built = new Map<string, THREE.Group>();
  const made: THREE.BufferGeometry[] = [];
  return {
    group,
    add(x, z, material, geometry, { shadow = true } = {}) {
      const where = whereIs(x, z, size);
      if (!where) {
        geometry.dispose();
        return false;
      }
      const key = "slot" in where ? `slot ${where.slot}` : `corner ${where.corner}`;
      let bin = bins.get(key);
      if (!bin) {
        bin = new Map();
        bins.set(key, bin);
      }
      let entry = bin.get(material);
      if (!entry) {
        entry = { list: [], shadow };
        bin.set(material, entry);
      }
      entry.list.push(geometry);
      return true;
    },
    build() {
      for (const [key, bin] of bins) {
        const g = new THREE.Group();
        g.name = key;
        for (const [material, { list, shadow }] of bin) {
          const merged = mergeGeometries(list);
          if (!merged) throw new Error(`plots: the things of "${material.name}" in ${key} do not share one set of attributes`);
          for (const one of list) one.dispose();
          const mesh = new THREE.Mesh(merged, material);
          mesh.name = `${key} ${material.name}`;
          mesh.castShadow = shadow;
          mesh.receiveShadow = true;
          g.add(mesh);
          made.push(merged);
        }
        built.set(key, g);
        group.add(g);
      }
      bins.clear();
      return group;
    },
    setTaken(slots) {
      for (const [key, g] of built) g.visible = !(key.startsWith("slot ") && slots.includes(Number(key.slice(5))));
    },
    dispose() {
      for (const g of made) g.dispose();
    },
  };
}
