import * as THREE from "three";

/**
 * Water material: a lit, shadowed, reflecting material coloured by how deep it is at each point, with a
 * surface that never lies still, froth, and a flow. Geometry lives in `recipes/water.ts`.
 */

/** The water's look. */
export interface WaterOptions {
  readonly name?: string;
  /** Its detail texture (`rippleDetail`). */
  readonly ripple: THREE.Texture;
  readonly shallow?: THREE.ColorRepresentation; readonly deep?: THREE.ColorRepresentation; readonly froth?: THREE.ColorRepresentation;
  /** How fast it darkens with depth, per metre. */
  readonly fall?: number;
  /** The depth, metres, at which it has faded in from nothing. */
  readonly edge?: number;
  /** How much shows through where it is shallow: 0 all, 1 none. */
  readonly clear?: number;
  /** Pale swirls in the deep, 0–1. */
  readonly cloud?: number;
  /** Ripples per metre. */
  readonly scale?: number;
  /** How far the surface leans. */
  readonly strength?: number;
  readonly speed?: number;
  readonly shoreFroth?: number;
  /** Metres. */
  readonly shoreWidth?: number;
  readonly rough?: number;
  /** How much of the sky it gives back. */
  readonly mirror?: number;
  /** How much of the sun. */
  readonly glint?: number;
  /** Light of its own. */
  readonly glow?: number;
}

/** The water's material; `userData.uniforms` holds `uWaterTime`, `uGlow` and the rest, to drive it. */
export function waterMaterial({ name = "water", ripple, shallow = "#58c4a4", deep = "#0b5b5e", froth = "#eef3ea", fall = 1.6, edge = 0.05, clear = 0.55, cloud = 0.25,
  scale = 0.22, strength = 0.35, speed = 1, shoreFroth = 0.5, shoreWidth = 0.1, rough = 0.08, mirror = 1, glint = 1, glow = 0 }: WaterOptions): THREE.MeshPhysicalMaterial {
  const uniforms = {
    uRipple: { value: ripple }, uWaterTime: { value: 0 }, uGlow: { value: glow },
    uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) }, uFroth: { value: new THREE.Color(froth) },
    uWater: { value: new THREE.Vector4(fall, edge, clear, cloud) },
    uWave: { value: new THREE.Vector3(scale, strength, speed) },
    uShore: { value: new THREE.Vector2(shoreFroth, shoreWidth) },
  };
  const material = new THREE.MeshPhysicalMaterial({ name, roughness: rough, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: mirror, specularIntensity: glint });
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute float aDepth; attribute float aFroth; attribute vec2 aFlow;
        varying vec3 vWaterPos; varying float vDepth; varying float vFroth; varying vec2 vFlow;`)
      .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
        vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vDepth = aDepth; vFroth = aFroth; vFlow = aFlow;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D uRipple; uniform float uWaterTime; uniform float uGlow; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFroth;
        uniform vec4 uWater; uniform vec3 uWave; uniform vec2 uShore;
        varying vec3 vWaterPos; varying float vDepth; varying float vFroth; varying vec2 vFlow;
        vec2 waterLean; float waterFroth; float waterDeep;`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          vec2 at = vWaterPos.xz * uWave.x;
          float t = uWaterTime * uWave.z;
          // what flows is drawn twice, half a beat apart, each carried along and faded out as the other fades in
          float beat = fract(t * 0.25), other = fract(t * 0.25 + 0.5);
          vec2 run = vFlow * uWave.x * 4.0;
          vec3 a = texture2D(uRipple, at - run * beat).rgb;
          vec3 b = texture2D(uRipple, at - run * other + vec2(0.37, 0.61)).rgb;
          vec3 carried = mix(a, b, abs(1.0 - 2.0 * beat));
          vec3 fine = texture2D(uRipple, at * 2.3 + t * vec2(0.021, -0.016)).rgb;
          vec3 slow = texture2D(uRipple, at * 0.9 - t * vec2(0.012, 0.017)).rgb;
          waterLean = ((carried.rg - 0.5) + (fine.rg - 0.5) * 0.6 + (slow.rg - 0.5)) * uWave.y;
          float depth = max(vDepth, 0.0);
          waterDeep = 1.0 - exp(-depth * uWater.x);
          vec3 tint = mix(uShallow, uDeep, waterDeep);
          tint = mix(tint, uShallow * 1.1, uWater.w * smoothstep(0.5, 0.8, slow.b) * waterDeep);
          float white = max(vFroth, uShore.x * (1.0 - smoothstep(0.0, uShore.y, depth)));
          waterFroth = clamp(white * smoothstep(0.32, 0.72, carried.b * 0.85 + fine.b * 0.25 + white * 0.28), 0.0, 1.0);
          diffuseColor.rgb = mix(tint, uFroth, waterFroth);
          diffuseColor.a = smoothstep(0.0, uWater.y, vDepth) * mix(uWater.z, 1.0, max(waterDeep, waterFroth));
        }`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.7, waterFroth);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(normal + mat3(viewMatrix) * vec3(-waterLean.x, 0.0, -waterLean.y) * (1.0 - 0.7 * waterFroth));`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.35 + 0.65 * waterDeep);`);
  };
  return material;
}
