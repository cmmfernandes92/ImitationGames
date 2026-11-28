import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { range, rng } from "./rng.ts";
import { makeRidge } from "./terrain.ts";
import { makeTree } from "./trees.ts";

/* ------------------------------------------------------------------ *
 * The land behind a place: stars, a mountain, a slope falling to a
 * valley of firs. Built as if you looked out toward −z from z = `c`;
 * turn the group to face any other way.
 * ------------------------------------------------------------------ */

/** A layout's `outside`, as far as the land needs it. */
export interface LandOptions {
  readonly seed: number;
  readonly stars: number;
  readonly trees: number;
  /** The height of the valley floor: the place stands above it. */
  readonly valley: number;
}

export function buildLand(O: LandOptions, c: number): THREE.Group {
  const land = new THREE.Group();
  land.name = "land";
  const r = rng(O.seed);
  // stars, thin above the haze
  const n = O.stars, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = range(r, -1.4, 1.4), e = Math.asin(range(r, 0.06, 0.95));
    p.set([Math.sin(a) * Math.cos(e) * 380, Math.sin(e) * 380, -Math.cos(a) * Math.cos(e) * 380], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9aa8c8, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7, depthWrite: false }));
  stars.userData.noRays = true;
  land.add(stars);

  // the mountain: one dark near peak, a paler range behind
  land.add(makeRidge(r, { width: 240, height: 50, peaks: 2, distance: 290, angle: Math.PI + 0.08, tone: 0.05 }));
  for (const [a, d, h, t] of [[Math.PI - 0.4, 340, 48, 0.3], [Math.PI + 0.45, 330, 44, 0.35], [Math.PI + 0.12, 400, 40, 0.5]] as const) {
    land.add(makeRidge(r, { width: 300, height: h, peaks: 4, distance: d, angle: a, tone: t }));
  }
  // the place stands high: a slope falls from just below it to a valley of firs
  const valley = O.valley;
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = valley;
  // from just under the edge down to the valley floor 45 m out
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(160, Math.hypot(45, valley + 0.8)), groundMat);
  slope.rotation.x = -Math.PI / 2 - Math.atan2(-(valley + 0.8), 45);
  slope.position.set(0, (valley - 0.8) / 2, c - 1 - 22.5);
  land.add(ground, slope);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (let i = 0; i < O.trees; i++) {
    const a = range(r, -1.2, 1.2), d = Math.sqrt(range(r, 32 ** 2, 230 ** 2));
    const t = makeTree(r, r() < 0.6 ? "spruce" : "fir");
    t.position.set(Math.sin(a) * d, valley, c - Math.cos(a) * d);
    t.scale.setScalar(range(r, 0.55, 0.95));
    t.updateMatrix();
    for (const part of t.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      const list = byMat.get(part.material) ?? [];
      list.push(part.geometry.applyMatrix4(t.matrix));
      byMat.set(part.material, list);
    }
  }
  for (const [mat, geos] of byMat) land.add(new THREE.Mesh(mergeGeometries(geos), mat));
  return land;
}
