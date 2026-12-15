import * as THREE from "three";

/**
 * Light through a leaf: seen against the sun, a leaf drawn on both sides is lit from behind, unless the sun's own
 * shadow says something stands between it and the sun. The sun is the scene's first directional light.
 */

/** How much of the sun comes through, and in what colour. */
export interface ThroughOptions {
  /** How much of the sun's light comes through, 0–1. */
  readonly amount?: number;
  /** What the leaf does to it. */
  readonly tint?: THREE.ColorRepresentation;
  /** The share of that which also comes through a whole crown, whatever the sun's shadow says (0: none). */
  readonly deep?: number;
}

/** Adds light through leaves to a standard material. Call it after `sway()`: it keeps what was already added. Returns the material. */
export function through<M extends THREE.Material>(material: M, { amount = 0.6, tint = "#c8e070", deep = 0 }: ThroughOptions = {}): M {
  const uniforms = { uThrough: { value: new THREE.Color(tint).multiplyScalar(amount) }, uThroughDeep: { value: new THREE.Color(tint).multiplyScalar(amount * deep) } };
  // (three's own onBeforeCompile is an empty method, so there is always one before)
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uThrough; uniform vec3 uThroughDeep;")
      .replace("#include <lights_fragment_begin>", /* glsl */ `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
          // (directLight is still the sun's, with its shadow in its colour)
          reflectedLight.directDiffuse += directLight.color * uThrough * max(dot(-geometryNormal, directionalLights[0].direction), 0.0) * diffuseColor.rgb * RECIPROCAL_PI;
          ${deep > 0 ? "reflectedLight.directDiffuse += directionalLights[0].color * uThroughDeep * max(dot(-geometryNormal, directionalLights[0].direction), 0.0) * diffuseColor.rgb * RECIPROCAL_PI;" : ""}
        #endif`);
  };
  material.customProgramCacheKey = () => `${key}|${before.toString().length}|through${deep > 0 ? "-deep" : ""}`;
  return material;
}
