import * as THREE from "three";

/**
 * The earth: the one material the land and the rocks on it wear. A standard material whose grain comes from detail
 * textures laid along the world's axes (so a cliff is not smeared and a rock needs no unwrapping), with two surfaces
 * per point (`color`, what it is made of; `aOver`, what lies on it; `aMix`, how much) whose edge follows the grain,
 * and the grain's relief measured in metres, so it looks the same near and far.
 * Geometry: position, normal, and (see `paintGeometry`) color, aOver, aMix.
 */

/** The earth's look. */
export interface EarthOptions {
  readonly name?: string;
  /** Detail textures (`earthDetail`) seen from above and from the sides. */
  readonly top: THREE.Texture;
  readonly side?: THREE.Texture;
  /** Metres to one repeat: [top, side]. */
  readonly tile?: readonly [number, number];
  /** Metres of relief. */
  readonly relief?: number;
  /** How far the grain moves the edge between the two surfaces; negative: the hollows fill first. */
  readonly breakup?: number;
  /** How much the grain shades the colour. */
  readonly tone?: number;
  readonly rough?: number;
  /** The roughness of what lies on top. */
  readonly overRough?: number;
  /** The share of the relief left under what lies on top. */
  readonly overRelief?: number;
  /** One colour, if the geometry carries none. */
  readonly color?: THREE.ColorRepresentation | null;
}

/** The earth's material; `userData.uniforms` holds its uniforms. */
export function earthMaterial({ name = "earth", top, side = top, tile = [2, 2], relief = 0.03, breakup = 0.7, tone = 0.9, rough = 0.95, overRough = 0.9, overRelief = 0.5, color = null }: EarthOptions): THREE.MeshStandardMaterial {
  const uniforms = {
    uTop: { value: top }, uSide: { value: side },
    uTile: { value: new THREE.Vector2(tile[0], tile[1]) },
    uEarth: { value: new THREE.Vector4(relief, breakup, tone, overRelief) },
    uOverRough: { value: overRough },
  };
  const material = new THREE.MeshStandardMaterial({ name, color: color ?? 0xffffff, vertexColors: color == null, roughness: rough, metalness: 0 });
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute vec3 aOver; attribute float aMix;
        varying vec3 vEarthPos; varying vec3 vEarthNormal; varying vec3 vOver; varying float vMix;`)
      .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
        vec4 earthAt = vec4(transformed, 1.0);
        vec3 earthUp = objectNormal;
        #ifdef USE_INSTANCING
          earthAt = instanceMatrix * earthAt; earthUp = mat3(instanceMatrix) * earthUp;
        #endif
        vEarthPos = (modelMatrix * earthAt).xyz;
        vEarthNormal = mat3(modelMatrix) * earthUp;
        vOver = aOver; vMix = aMix;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D uTop; uniform sampler2D uSide; uniform vec2 uTile; uniform vec4 uEarth; uniform float uOverRough;
        varying vec3 vEarthPos; varying vec3 vEarthNormal; varying vec3 vOver; varying float vMix;
        vec4 earthGrain; float earthOver;`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          vec3 w = abs(normalize(vEarthNormal));
          w = w * w; w = w * w; w /= (w.x + w.y + w.z);
          earthGrain = texture2D(uSide, vEarthPos.zy / uTile.y) * w.x + texture2D(uTop, vEarthPos.xz / uTile.x) * w.y + texture2D(uSide, vEarthPos.xy / uTile.y) * w.z;
          earthOver = smoothstep(0.44, 0.56, vMix + (earthGrain.g - 0.5) * uEarth.y);
          float broad = texture2D(uTop, vEarthPos.xz / (uTile.x * 5.3) + 0.37).b;   // a slower mottling, so the repeat does not show
          vec3 under = diffuseColor.rgb * (1.0 + uEarth.z * (earthGrain.r - 0.5) * 2.0) * (0.72 + 0.56 * broad);
          diffuseColor.rgb = mix(max(under, vec3(0.0)), vOver * (0.86 + 0.28 * earthGrain.r), earthOver);
        }`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uOverRough, earthOver);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        {
          float h = earthGrain.g * uEarth.x * mix(1.0, uEarth.w, earthOver);
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          det = det < 0.0 ? min(det, -1e-9) : max(det, 1e-9);
          vec3 lean = clamp((dFdx(h) * r1 + dFdy(h) * r2) / det, vec3(-3.0), vec3(3.0));
          normal = normalize(normal - lean);
        }`);
  };
  return material;
}
