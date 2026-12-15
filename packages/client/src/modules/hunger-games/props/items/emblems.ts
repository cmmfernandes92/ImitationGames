import * as THREE from "three";
import { slab, V, type Paint, type Point2, type Work } from "./work.ts";

/**
 * Relief emblems embossed onto Capitol-issue supplies (wheat sprig for rations, inlaid cross for medicine).
 * Authored 1 unit tall in the x–y plane facing +z; placed with `emblemOn()`.
 */

const HEIGHT = 0.018;

const raised = (W: Work, matrix: THREE.Matrix4, outline: readonly Point2[], paint: Paint, height = HEIGHT): void =>
  slab(W, outline, 0, height, paint, { matrix, bevel: height * 0.7 });

/** Embosses a wheat sprig emblem onto `W` at `matrix`. */
export function wheat(W: Work, matrix: THREE.Matrix4, paint: Paint): void {
  const grain = (x: number, y: number, lean: number): void => {
    const c = Math.cos(lean);
    const s = Math.sin(lean);
    raised(W, matrix, ([[0, 0], [0.06, 0.1], [0, 0.27], [-0.06, 0.1]] as const).map(([u, v]): Point2 => [x + u * c + v * s, y - u * s + v * c]), paint);
  };
  raised(W, matrix, [[-0.016, -0.5], [0.016, -0.5], [0.016, 0.26], [-0.016, 0.26]], paint, HEIGHT * 0.7);
  for (let i = 0; i < 4; i++) {
    const y = -0.3 + i * 0.15;
    grain(0.012, y, 0.62);
    grain(-0.012, y + 0.04, -0.62);
  }
  grain(0, 0.24, 0);
}

/** Embosses an equal-armed cross inlay with a contrasting `edge` outline onto `W` at `matrix`. */
export function cross(W: Work, matrix: THREE.Matrix4, paint: Paint, edge: Paint = paint): void {
  const half = 0.5;
  const arm = 0.17;
  const line = 0.035;
  const was = W.tone;
  const lay = (h: number, a: number, what: Paint, z: number): void => {
    const rects: readonly (readonly Point2[])[] = [
      [[-a, -h], [a, -h], [a, h], [-a, h]],
      [[-h, -a], [-a, -a], [-a, a], [-h, a]],
      [[a, -a], [h, -a], [h, a], [a, a]],
    ];
    for (const o of rects) {
      const p0 = o[0] as Point2;
      W.poly(o.map(([x, y]) => V(x, y, z).applyMatrix4(matrix)), what, V(p0[0], p0[1], z - 1).applyMatrix4(matrix));
    }
  };
  W.tone = 0;
  lay(half, arm, edge, HEIGHT * 0.4);
  lay(half - line, arm - line, paint, HEIGHT * 0.7);
  W.tone = was;
}

/** Builds a transform matrix placing a 1-unit-tall emblem at `at`, facing `normal`, oriented toward `up`, lifted by `lift`. */
export function emblemOn(at: THREE.Vector3, normal: THREE.Vector3, up: THREE.Vector3, size: number, lift = 0): THREE.Matrix4 {
  const z = normal.clone().normalize();
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).scale(V(size, size, size)).setPosition(at.clone().addScaledVector(z, lift));
}
