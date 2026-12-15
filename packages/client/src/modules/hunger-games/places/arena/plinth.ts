import * as THREE from "three";
import { buildPlinthGeometry } from "./plinth/geometry.ts";
import { buildPlinthMaterial } from "./plinth/material.ts";
import {
  PLINTH_DEFAULTS,
  type Plinth,
  type PlinthMirrorOptions,
  type PlinthOptions,
  type PlinthPoint,
  type PlinthTrimOptions,
  type ResolvedPlinthOptions,
} from "./plinth/types.ts";

/**
 * Polished crazed-marble plinth slab for the Cornucopia floor in the arena: convex polygon with optional bevelled
 * gold edge, multi-scale crazed marble and crisp distance-field cracks, sky reflection with glare compression, and
 * an optional local planar mirror for what stands on it.
 */

export { PLINTH_DEFAULTS };
export type { Plinth, PlinthMirrorOptions, PlinthOptions, PlinthPoint, PlinthTrimOptions };

/** Builds a polished crazed-marble plinth slab over a convex `outline`. */
export function makePlinth(options: PlinthOptions = {}): Plinth {
  const O: ResolvedPlinthOptions = {
    ...PLINTH_DEFAULTS,
    ...options,
    clouds: { ...PLINTH_DEFAULTS.clouds, ...options.clouds },
    cracks: { ...PLINTH_DEFAULTS.cracks, ...options.cracks },
    env: { ...PLINTH_DEFAULTS.env, ...options.env },
    glare: { ...PLINTH_DEFAULTS.glare, ...options.glare },
    trim: options.trim === null ? null : { ...PLINTH_DEFAULTS.trim, ...options.trim },
    mirror: options.mirror === null ? null : { ...PLINTH_DEFAULTS.mirror, ...options.mirror },
  };
  if (!O.outline || O.outline.length < 3) throw new Error("plinth: it needs an `outline` of three points or more");
  const [cx, cz] = O.centre;
  const top = O.y + O.rise;
  const cut = O.trim ? Math.min(O.trim.width, O.rise) : 0;

  const geom = buildPlinthGeometry({ outline: O.outline, centre: O.centre, y: O.y, top, foot: O.foot, cut });
  const surface = buildPlinthMaterial(O, top);
  const { material, uniforms, uEnv, uMirrorNear, tint, mirror } = surface;

  const group = new THREE.Group();
  group.name = "plinth";
  const topMesh = new THREE.Mesh(geom.top, material);
  topMesh.name = "plinth-top";
  topMesh.receiveShadow = true;
  if (mirror && O.mirror) {
    const eye = new THREE.Vector3();
    const centre = new THREE.Vector3();
    const [near, gone] = O.mirror.far;
    topMesh.onBeforeRender = (renderer, scene, camera) => {
      const d = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(topMesh.localToWorld(centre.set(cx, top, cz)));
      const k = Math.min(1, Math.max(0, (gone - d) / Math.max(1e-3, gone - near)));
      uMirrorNear.value = k * k * (3 - 2 * k);
      if (k > 0) mirror.render(renderer, scene, camera);
    };
  }
  group.add(topMesh);

  const sideMaterial = new THREE.MeshStandardMaterial({ name: "plinth-side", color: tint, roughness: 0.3, metalness: 0 });
  const sideMesh = new THREE.Mesh(geom.side, sideMaterial);
  sideMesh.name = "plinth-side";
  sideMesh.castShadow = sideMesh.receiveShadow = true;
  group.add(sideMesh);

  let trimMaterial: THREE.MeshStandardMaterial | null = null;
  let trimMesh: THREE.Mesh | null = null;
  if (cut && O.trim && geom.trim) {
    trimMaterial = new THREE.MeshStandardMaterial({ name: "plinth-trim", color: O.trim.color, roughness: O.trim.roughness, metalness: 1, emissive: O.trim.color, emissiveIntensity: O.trim.glow });
    trimMesh = new THREE.Mesh(geom.trim, trimMaterial);
    trimMesh.name = "plinth-trim";
    trimMesh.castShadow = trimMesh.receiveShadow = true;
    group.add(trimMesh);
  }

  const sky = O.sky;
  return {
    group,
    top: topMesh,
    material,
    uniforms,
    mirror,
    height: top,
    heightAt: (x, z) => (geom.over(x, z) ? top : O.y),
    setSky(env) { uEnv.y = sky / Math.max(env, 0.05); },
    dispose() {
      for (const m of [topMesh, sideMesh, trimMesh]) m?.geometry.dispose();
      sideMaterial.dispose();
      trimMaterial?.dispose();
      surface.dispose();
    },
  };
}
