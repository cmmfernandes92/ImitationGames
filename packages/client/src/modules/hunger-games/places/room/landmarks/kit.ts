import * as THREE from "three";
import { range, rng, type Random } from "../../../../../stage/kit/rng.ts";

/**
 * Shared builder for tabletop sector landmarks: places instanced miniature cut-stone markers in hex slots and
 * corners, hiding any slot's markers whenever a playing piece occupies that slot (`setTaken`).
 */

export type LandmarkShapeName = "cone6" | "cone5" | "cone4" | "stump6" | "post6" | "disc" | "block" | "ball";

export interface LandmarkHex {
  readonly key: string;
  readonly ring: number;
  readonly centre: readonly [number, number];
}

export interface LandmarkOptions {
  readonly hexes: readonly LandmarkHex[];
  readonly size: number;
  readonly slots: readonly (readonly [number, number])[];
  readonly radius: number;
  readonly seed?: number;
}

export interface LandmarkPlace {
  readonly 0: number;
  readonly 1: number;
  readonly hex: string;
  readonly slot: number | null;
}

export interface LandmarkMaterialSpec {
  readonly color: THREE.ColorRepresentation;
  readonly rough?: number;
  readonly metal?: number;
  readonly coat?: number;
}

export interface Landmark {
  readonly group: THREE.Group;
  readonly count: number;
  /** Hides landmark instances standing in occupied slots of `hex`. */
  setTaken(hex: string, held: readonly number[]): void;
  dispose(): void;
}

export interface LandmarkCorner {
  readonly i: number;
  at(reach: number, turn?: number): LandmarkPlace;
}

export interface LandmarkSlot {
  readonly k: number;
  /** Outward alignment (-1..1) toward the dome side of the hex. */
  readonly o: number;
  at(d?: number, a?: number): LandmarkPlace;
}

export interface LandmarkHexVisit {
  readonly hex: LandmarkHex;
  readonly landmark: boolean;
  readonly corners: readonly LandmarkCorner[];
  readonly slots: readonly LandmarkSlot[];
}

export interface LandmarkKit {
  readonly r: Random;
  range(a: number, b: number): number;
  chance(p: number): boolean;
  each(fn: (visit: LandmarkHexVisit) => void): void;
  near(p: LandmarkPlace, dx: number, dz: number): LandmarkPlace;
  mid(a: LandmarkPlace, b: LandmarkPlace): LandmarkPlace;
  facing(a: LandmarkPlace, b: LandmarkPlace): number;
  add(shape: LandmarkShapeName, material: string, p: LandmarkPlace, y: number, scale: readonly [number, number, number], ry?: number): void;
  build(materials: Readonly<Record<string, LandmarkMaterialSpec>>, name?: string): Landmark;
}

const SHAPES: Readonly<Record<LandmarkShapeName, () => THREE.BufferGeometry>> = {
  cone6: () => new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0),
  cone5: () => new THREE.ConeGeometry(1, 1, 5, 1).translate(0, 0.5, 0),
  cone4: () => new THREE.ConeGeometry(1, 1, 4, 1).translate(0, 0.5, 0),
  stump6: () => new THREE.CylinderGeometry(0.45, 1, 1, 6, 1).translate(0, 0.5, 0),
  post6: () => new THREE.CylinderGeometry(1, 1, 1, 6, 1).translate(0, 0.5, 0),
  disc: () => new THREE.CylinderGeometry(1, 1, 1, 12, 1).translate(0, 0.5, 0),
  block: () => new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0),
  ball: () => new THREE.IcosahedronGeometry(1, 0).translate(0, 1, 0),
};

/** Maximum slot-piece reach as a fraction of hex size, keeping pieces inside the sub-hex. */
export const SLOT_REACH = 0.21;

/** Creates a seeded tabletop landmark builder over a sector's hexes. */
export function makeKit({ hexes, size: S, slots, radius, seed = 1 }: LandmarkOptions): LandmarkKit {
  const r = rng(seed);
  const parts = new Map<string, { hex: string; slot: number | null; matrix: THREE.Matrix4 }[]>();
  const angles = Array.from({ length: 6 }, (_, i) => ((30 + 60 * i) * Math.PI) / 180);
  const place = (x: number, z: number, hex: string, slot: number | null): LandmarkPlace =>
    Object.assign([x, z] as [number, number], { hex, slot });

  return {
    r,
    range: (a, b) => range(r, a, b),
    chance: (p) => r() < p,
    each(fn) {
      for (const h of hexes) {
        if (h.ring < radius - 1) continue;
        const landmark = h.ring === radius;
        const len = Math.hypot(h.centre[0], h.centre[1]) || 1;
        const out: [number, number] = [h.centre[0] / len, h.centre[1] / len];
        const bearing = Math.atan2(out[0], -out[1]);
        const corners: LandmarkCorner[] = angles
          .map((a) => ({ a, far: Math.sin(a) * out[0] - Math.cos(a) * out[1] }))
          .sort((p, q) => q.far - p.far)
          .slice(0, landmark ? 3 : 2)
          .map((c, i) => ({
            i,
            at: (reach: number, turn = 0) => place(h.centre[0] + Math.sin(c.a + turn) * S * reach, h.centre[1] - Math.cos(c.a + turn) * S * reach, h.key, null),
          }));
        const places: LandmarkSlot[] = slots.map(([sx, sz], k) => ({
          k,
          o: k ? (sx * out[0] + sz * out[1]) / Math.hypot(sx, sz) : 0,
          at: (d = 0, a = 0) => place(h.centre[0] + sx + Math.sin(bearing + a) * d, h.centre[1] + sz - Math.cos(bearing + a) * d, h.key, k),
        }));
        fn({ hex: h, landmark, corners, slots: places });
      }
    },
    near: (p, dx, dz) => place(p[0] + dx, p[1] + dz, p.hex, p.slot),
    mid: (a, b) => place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a.hex, a.slot),
    facing: (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
    add(shape, material, p, y, scale, ry = 0) {
      const k = `${shape}|${material}`;
      let list = parts.get(k);
      if (!list) {
        list = [];
        parts.set(k, list);
      }
      list.push({
        hex: p.hex,
        slot: p.slot ?? null,
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(p[0], y, p[1]),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry),
          new THREE.Vector3(scale[0], scale[1], scale[2]),
        ),
      });
    },
    build(materials, name = "landmark") {
      const group = new THREE.Group();
      const owned: THREE.BufferGeometry[] = [];
      const drawn: { mesh: THREE.InstancedMesh; list: { hex: string; slot: number | null; matrix: THREE.Matrix4 }[] }[] = [];
      group.name = name;
      const mats: Record<string, THREE.MeshPhysicalMaterial> = Object.fromEntries(
        Object.entries(materials).map(([k, m]) => [
          k,
          new THREE.MeshPhysicalMaterial({
            name: `${name}-${k}`,
            color: m.color,
            roughness: m.rough ?? 0.25,
            metalness: m.metal ?? 0,
            flatShading: true,
            clearcoat: m.coat ?? 0.6,
            clearcoatRoughness: 0.2,
          }),
        ]),
      );
      let count = 0;
      for (const [k, list] of parts) {
        const [shape, material] = k.split("|") as [LandmarkShapeName, string];
        const geo = SHAPES[shape]();
        const mat = mats[material];
        if (!mat) throw new Error(`landmark "${name}": unknown material "${material}"`);
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.name = `${name}-${shape}-${material}`;
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        owned.push(geo);
        drawn.push({ mesh, list });
        count += list.length;
      }
      const gone = new THREE.Matrix4().makeScale(0, 0, 0);
      const taken = new Map<string, Set<number>>();
      const draw = (): void => {
        for (const { mesh, list } of drawn) {
          list.forEach((p, i) => mesh.setMatrixAt(i, p.slot !== null && taken.get(p.hex)?.has(p.slot) ? gone : p.matrix));
          mesh.instanceMatrix.needsUpdate = true;
        }
      };
      draw();
      return {
        group,
        count,
        setTaken(hex, held) {
          taken.set(hex, new Set(held));
          draw();
        },
        dispose() {
          for (const g of owned) g.dispose();
          for (const m of Object.values(mats)) m.dispose();
        },
      };
    },
  };
}
