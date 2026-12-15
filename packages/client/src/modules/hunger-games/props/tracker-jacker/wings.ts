import * as THREE from "three";
import { V } from "../../../../stage/kit/facets.ts";
import type { Random } from "../../../../stage/kit/rng.ts";
import type { JackerMaterials, WingRig } from "./types.ts";

const WING: readonly (readonly [number, number])[] = [
  [0, 0], [0.08, 0.022], [0.3, 0.045], [0.55, 0.055], [0.8, 0.045], [0.95, 0.02], [1, -0.02],
  [0.96, -0.07], [0.85, -0.125], [0.68, -0.16], [0.48, -0.15], [0.28, -0.1], [0.1, -0.04],
];

const VEINS: readonly (readonly [readonly (readonly [number, number])[], number])[] = [
  [[[0, 0], [0.08, 0.022], [0.3, 0.045], [0.55, 0.055], [0.8, 0.045], [0.95, 0.02], [1, -0.02]], 0.014],
  [[[1, -0.02], [0.96, -0.07], [0.85, -0.125], [0.68, -0.16], [0.48, -0.15], [0.28, -0.1], [0.1, -0.04], [0, 0]], 0.005],
  [[[0, 0], [0.35, 0.02], [0.7, 0.01], [0.97, -0.03]], 0.008],
  [[[0, 0], [0.3, -0.03], [0.6, -0.07], [0.88, -0.11]], 0.007],
  [[[0, 0], [0.22, -0.065], [0.5, -0.148]], 0.006],
  [[[0.35, 0.02], [0.3, -0.03]], 0.005],
  [[[0.7, 0.01], [0.6, -0.07]], 0.005],
  [[[0.6, -0.07], [0.54, -0.155]], 0.005],
  [[[0.5, 0.053], [0.52, 0.016]], 0.005],
  [[[0.3, -0.03], [0.25, -0.092]], 0.005],
  [[[0.82, 0.043], [0.84, -0.01]], 0.004],
  [[[0.78, -0.095], [0.76, -0.142]], 0.004],
];

/** Builds fore and hind veined wing pairs with motion-blur ghost blades. */
export function buildWings(
  frame: THREE.Group,
  r: Random,
  geos: THREE.BufferGeometry[],
  materials: JackerMaterials,
): WingRig[] {
  const { wingMat, veinMat, ghostMat, ghostVeins } = materials;

  const wingGeometry = (length: number): { flat: THREE.BufferGeometry; veins: THREE.BufferGeometry } => {
    const shape = new THREE.Shape(WING.map(([x, z]) => new THREE.Vector2(x * length, z * length)));
    const flat = new THREE.ShapeGeometry(shape).toNonIndexed();
    const p = flat.getAttribute("position");
    const tones = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), 0, p.getY(i));
    for (let i = 0; i < p.count; i += 3) {
      const k = 0.8 + r() * 0.4;
      tones.fill(k, i * 3, i * 3 + 9);
    }
    flat.setAttribute("color", new THREE.BufferAttribute(tones, 3));
    flat.computeVertexNormals();
    const pos: number[] = [];
    for (const [path, thick] of VEINS) {
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i] as readonly [number, number];
        const [bx, bz] = path[i + 1] as readonly [number, number];
        const l = Math.hypot(bx - ax, bz - az);
        const nx = (-(bz - az) / l) * thick * 0.5;
        const nz = ((bx - ax) / l) * thick * 0.5;
        const c = ([[ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz], [ax + nx, az + nz]] as const).map(([x, z]) => [x * length, 0.0006, z * length] as const);
        pos.push(...c[0]!, ...c[1]!, ...c[2]!, ...c[0]!, ...c[2]!, ...c[3]!);
      }
    }
    const veins = new THREE.BufferGeometry();
    veins.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    veins.computeVertexNormals();
    geos.push(flat, veins);
    return { flat, veins };
  };

  const wings: WingRig[] = [];
  for (const side of [1, -1]) {
    const mirror = new THREE.Group();
    mirror.scale.x = side;
    frame.add(mirror);
    for (const [name, length, at, lag] of [["fore", 1.1, V(0.055, 0.435, 0.2), 0], ["hind", 0.8, V(0.055, 0.42, 0.12), 0.5]] as const) {
      const g = wingGeometry(length);
      const sweepBack = new THREE.Group();
      sweepBack.position.copy(at);
      mirror.add(sweepBack);
      const blade = (flatMat: THREE.Material, veinsMat: THREE.Material): { flap: THREE.Group; twist: THREE.Group } => {
        const flap = new THREE.Group();
        const twist = new THREE.Group();
        const sheet = new THREE.Mesh(g.flat, flatMat);
        const lines = new THREE.Mesh(g.veins, veinsMat);
        sheet.renderOrder = 3;
        lines.renderOrder = 2;
        twist.add(lines, sheet);
        flap.add(twist);
        sweepBack.add(flap);
        return { flap, twist };
      };
      wings.push({ name, lag, sweepBack, real: blade(wingMat, veinMat), ghost: blade(ghostMat, ghostVeins) });
    }
  }
  return wings;
}
