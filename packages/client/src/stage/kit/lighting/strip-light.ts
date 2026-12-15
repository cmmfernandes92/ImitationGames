import * as THREE from "three";

/**
 * Line-segment area lights patched onto `MeshStandardMaterial` (or `MeshPhysicalMaterial`) shaders: each strip
 * casts soft 1/d to 1/d² diffuse light and a line highlight within `range` metres, without shadows.
 */

export type Vec3Tuple = readonly [number, number, number];

export interface StripLightSpec {
  /** First endpoint in world coordinates (metres). */
  readonly a: Vec3Tuple;
  /** Second endpoint in world coordinates (metres). */
  readonly b: Vec3Tuple;
  /** Direction the strip shines; omit for omnidirectional emission. */
  readonly facing?: Vec3Tuple;
  /** Radiance per metre (emissive colour multiplied by width). */
  readonly color: THREE.Color;
}

export interface StripLightsOptions {
  /** Maximum reach of each strip in metres. */
  readonly range?: number;
  /** Global brightness multiplier. */
  readonly gain?: number;
  /** Specular clamp to prevent flaring on smooth surfaces. */
  readonly glare?: number;
  /** Minimum effective distance in metres (prevents point singularity near the strip). */
  readonly near?: number;
  /** Uniform bounce ambient light added to patched materials. */
  readonly ambient?: { readonly color: THREE.ColorRepresentation; readonly gain?: number } | null;
}

export interface StripLights {
  readonly count: number;
  readonly uniforms: Record<string, THREE.IUniform>;
  /** Patches a standard or physical material to be lit by these strips; returns the material. */
  apply<M extends THREE.MeshStandardMaterial>(material: M): M;
}

const PARS = (n: number): string => /* glsl */ `
#define STRIP_COUNT ${n}
uniform vec3 uStripA[STRIP_COUNT];
uniform vec3 uStripB[STRIP_COUNT];
uniform vec4 uStripFacing[STRIP_COUNT];
uniform vec3 uStripColor[STRIP_COUNT];
uniform float uStripRange, uStripGlare, uStripNear;
uniform vec3 uStripAmbient;
varying vec3 vStripWorld;`;

const LIGHT = /* glsl */ `
{
  vec3 sP = vStripWorld;
  vec3 sN = inverseTransformDirection(geometryNormal, viewMatrix);
  vec3 sV = inverseTransformDirection(geometryViewDir, viewMatrix);
  vec3 sR = reflect(-sV, sN);
  float reach2 = uStripRange * uStripRange;
  vec3 stripDiffuse = vec3(0.0), stripSpecular = vec3(0.0);
  for (int i = 0; i < STRIP_COUNT; i++) {
    vec3 a = uStripA[i], ab = uStripB[i] - a, toA = a - sP;
    float len2 = dot(ab, ab);
    // the point of the strip nearest here
    float t = clamp(-dot(toA, ab) / len2, 0.0, 1.0);
    vec3 toL = toA + ab * t;
    float d2 = dot(toL, toL);
    if (d2 > reach2) continue;
    float d = sqrt(d2) + 1e-4, len = sqrt(len2);
    vec3 l = toL / d;
    float facing = uStripFacing[i].w > 0.5 ? max(dot(uStripFacing[i].xyz, -l), 0.0) : 1.0;
    // a line of light: 1/d close to it, 1/d² far from it, and nothing beyond its reach
    float dn = max(d, uStripNear);   // right against the strip the light is its own width across, not a point: it stops growing
    float power = facing * (1.0 - smoothstep(uStripRange * 0.5, uStripRange, d)) * 2.0 * len / (dn * (2.0 * dn + len));
    if (power <= 0.0) continue;
    vec3 radiance = uStripColor[i] * power;
    stripDiffuse += radiance * max(dot(sN, l), 0.0);
    // its highlight: from the point of the strip nearest the mirrored line of sight
    float rl = dot(sR, ab), span = len2 - rl * rl;
    float ts = span > 1e-6 ? clamp((dot(sR, toA) * rl - dot(toA, ab)) / span, 0.0, 1.0) : t;
    vec3 ls = normalize(toA + ab * ts);
    stripSpecular += radiance * max(dot(sN, ls), 0.0) * BRDF_GGX(ls, sV, sN, material);
  }
  reflectedLight.directDiffuse += (stripDiffuse + uStripAmbient) * BRDF_Lambert(material.diffuseColor);
  reflectedLight.directSpecular += min(stripSpecular, vec3(uStripGlare));
}`;

/** Creates a reusable shader patch that adds line-segment strip lighting to standard/physical materials. */
export function makeStripLights(
  strips: readonly StripLightSpec[],
  { range = 4, gain = 1, glare = 6, near = 0.3, ambient = null }: StripLightsOptions = {},
): StripLights {
  const n = Math.max(1, strips.length);
  const pad = <T>(make: (s: StripLightSpec | undefined) => T): T[] => Array.from({ length: n }, (_, i) => make(strips[i]));
  const uniforms: Record<string, THREE.IUniform> = {
    uStripA: { value: pad((s) => new THREE.Vector3(...(s?.a ?? [0, -1000, 0]))) },
    uStripB: { value: pad((s) => new THREE.Vector3(...(s?.b ?? [0, -1001, 0]))) },
    uStripFacing: { value: pad((s) => (s?.facing ? new THREE.Vector4(...new THREE.Vector3(...s.facing).normalize().toArray(), 1) : new THREE.Vector4(0, 0, 0, 0))) },
    uStripColor: { value: pad((s) => (s ? s.color.clone().multiplyScalar(gain) : new THREE.Color(0))) },
    uStripRange: { value: range },
    uStripGlare: { value: glare },
    uStripNear: { value: near },
    uStripAmbient: { value: ambient ? new THREE.Color(ambient.color).multiplyScalar(ambient.gain ?? 1) : new THREE.Color(0) },
  };
  return {
    count: strips.length,
    uniforms,
    apply<M extends THREE.MeshStandardMaterial>(material: M): M {
      const before = material.onBeforeCompile;
      const key = material.customProgramCacheKey?.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        before?.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vStripWorld;")
          .replace("#include <project_vertex>", "#include <project_vertex>\nvStripWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${PARS(n)}`)
          .replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>\n${LIGHT}`);
      };
      material.customProgramCacheKey = () => `${key ? key() : ""}|strips:${n}`;
      material.needsUpdate = true;
      return material;
    },
  };
}
