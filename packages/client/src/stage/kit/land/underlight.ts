import type * as THREE from "three";

/**
 * Underlight shader hook: adds baked `aGlow` emissive response to a standard material.
 * Vertex baking (`bakeUnderlight`, `Lamp`) lives in `recipes/underlight.ts`.
 */

/** The glow's colour times how brightly it shows now: one object shared by every material it lights, so it is set once. */
export interface UnderlightUniform { value: THREE.Color }

/** Adds underlight to a standard material. Call it after whatever else is added (earth, sway): it keeps that. Returns the material. */
export function underlit<M extends THREE.Material>(material: M, light: UnderlightUniform): M {
  // (three's own onBeforeCompile is an empty method, so there is always one before)
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uUnderlight = light;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aGlow; varying float vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uUnderlight; varying float vGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uUnderlight * vGlow;");
  };
  material.customProgramCacheKey = () => `${key}|${material.name}|underlit`;
  return material;
}
