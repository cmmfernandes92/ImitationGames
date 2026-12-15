import * as THREE from "three";
import { makeLocalMirror, type LocalMirror } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import { CRACK_REACH, crazedMarble } from "../../../../../stage/kit/textures.ts";
import type { ResolvedPlinthOptions } from "./types.ts";

/** Built crazed-marble surface material, shader uniforms, textures, and optional local mirror. */
export interface PlinthMaterialSet {
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly uEnv: THREE.Vector3;
  readonly uMirrorNear: { value: number };
  readonly tint: THREE.Color;
  readonly mirror: LocalMirror | null;
  dispose(): void;
}

/** Builds the plinth's crazed-marble top material, distance-field crack shader, and local mirror. */
export function buildPlinthMaterial(O: ResolvedPlinthOptions, top: number): PlinthMaterialSet {
  const [cx, cz] = O.centre;
  const tex = crazedMarble({ seed: O.seed, ...O.stone });
  tex.map.anisotropy = tex.cracks.anisotropy = 16;
  const rawTint = O.stone.tint ?? [70, 12, 16];
  const tint = new THREE.Color().setRGB(rawTint[0] / 255, rawTint[1] / 255, rawTint[2] / 255, THREE.SRGBColorSpace);
  const mirror = O.mirror ? makeLocalMirror({ ...O.mirror, y: top }) : null;
  const LUMA = [0.2126, 0.7152, 0.0722] as const;
  const uEnv = new THREE.Vector3(O.env.diffuse, O.sky, O.colour);
  const uMirrorNear = { value: 1 };
  const uniforms: Record<string, THREE.IUniform> = {
    tStone: { value: tex.map },
    tCracks: { value: tex.cracks },
    tMirror: { value: mirror?.texture ?? null },
    uMirrorMatrix: { value: mirror?.matrix ?? new THREE.Matrix4() },
    uCentre: { value: new THREE.Vector2(cx, cz) },
    uFigure: { value: new THREE.Vector4(O.figure, O.clouds.tile, 1 / Math.max(tint.r * LUMA[0] + tint.g * LUMA[1] + tint.b * LUMA[2], 1e-4), O.clouds.gain) },
    uCrack: { value: new THREE.Vector4(O.cracks.tile, O.cracks.width / 2, CRACK_REACH * O.cracks.tile, O.cracks.bleed) },
    uCrackColor: { value: new THREE.Color().setRGB(O.cracks.color[0] / 255, O.cracks.color[1] / 255, O.cracks.color[2] / 255, THREE.SRGBColorSpace) },
    uCrackMatt: { value: O.cracks.matt },
    uEnv: { value: uEnv },
    uPolish: { value: new THREE.Vector3(O.polish, O.f0, O.mirror?.blur ?? 0) },
    uSkyline: { value: new THREE.Vector2(O.skyline[0], O.skyline[1]) },
    uLand: { value: new THREE.Vector3(O.land[0], O.land[1], O.land[2]) },
    uGlare: { value: new THREE.Vector2(O.glare.hold, O.glare.soft) },
    uMirrorNear,
    uMirrorClamp: { value: O.mirror?.clamp ?? 6 },
  };
  const material = new THREE.MeshStandardMaterial({ name: "plinth-top", roughness: O.roughness, metalness: 0 });
  material.userData.uniforms = uniforms;
  if (mirror) material.defines = { ...material.defines, PLINTH_MIRROR: 1 };
  material.customProgramCacheKey = () => `plinth-top:${mirror ? 1 : 0}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform mat4 uMirrorMatrix;
        varying vec3 vPlWorld; varying vec4 vPlMirror;`)
      .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
        vec4 plWorld = modelMatrix * vec4(transformed, 1.0);
        vPlWorld = plWorld.xyz; vPlMirror = uMirrorMatrix * plWorld;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D tStone, tCracks, tMirror;
        uniform vec2 uCentre, uSkyline, uGlare;
        uniform vec3 uCrackColor, uEnv, uPolish, uLand;
        uniform vec4 uFigure, uCrack;
        uniform float uCrackMatt, uMirrorClamp, uMirrorNear;
        varying vec3 vPlWorld; varying vec4 vPlMirror;
        const vec3 PL_LUMA = vec3(0.2126, 0.7152, 0.0722);
        float plCrack;   // how much of this point is a crack's filling
        mat2 plTurn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
        // the mirror's picture, kept finite: it holds gold in full sun, far brighter than white
        vec4 plMirror(vec2 at, float lod) {
          vec4 c = textureLod(tMirror, at, lod);
          return (c.r + c.g + c.b < 1e5) ? vec4(clamp(c.rgb, vec3(0.0), vec3(uMirrorClamp)), clamp(c.a, 0.0, 1.0)) : vec4(0.0);
        }`)
      .replace("#include <map_fragment>", /* glsl */ `
        {
          vec2 at = vPlWorld.xz - uCentre;
          // the stone, and the same stone laid large and turned: broad clouds over it, so no repeat is seen
          vec3 stone = texture2D(tStone, plTurn(0.41) * at / uFigure.x).rgb;
          float cloud = dot(texture2D(tStone, plTurn(-1.13) * at / uFigure.y + 0.37).rgb, PL_LUMA) * uFigure.z;
          stone *= mix(1.0, clamp(cloud, 0.45, 1.8), uFigure.w);

          // the long cracks: how far the nearest is, and whether it shows here. A second, larger reading of where they
          // show is laid across the first, so the same crack is not met again a tile further on.
          vec4 crack = texture2D(tCracks, plTurn(-0.27) * at / uCrack.x + 0.21);
          float also = texture2D(tCracks, plTurn(1.9) * at / (uCrack.x * 1.63) + 0.57).g;
          float away = crack.r * crack.r * uCrack.z;                             // metres
          vec2 fw = fwidth(vPlWorld.xz);
          float px = max(max(fw.x, fw.y), 1e-5);                                 // metres to a pixel
          float halfWide = uCrack.y * (0.5 + crack.b);
          float seen = max(halfWide, 0.6 * px);                                  // never thinner on screen than most of a pixel: it fades instead
          float line = (1.0 - smoothstep(seen - 0.5 * px, seen + 0.5 * px, away)) * clamp(halfWide / seen, 0.25, 1.0);
          float bled = exp(-away / max(halfWide * uCrack.w, 1e-4)) * 0.16;
          // along its length a crack is full here and all but closed there
          plCrack = clamp(line + bled, 0.0, 1.0) * crack.g * (0.3 + 0.7 * also) * (0.3 + 0.7 * smoothstep(0.25, 0.65, crack.b));
          diffuseColor.rgb = mix(stone, uCrackColor, plCrack);
        }`)
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          reflectedLight.indirectDiffuse *= uEnv.x;
          float down = normalize(cameraPosition - vPlWorld).y;                   // (the top is level: this is how squarely the eye meets it)
          float glance = 1.0 - clamp(down, 0.0, 1.0), glance2 = glance * glance;
          float fresnel = uPolish.y + (1.0 - uPolish.y) * glance2 * glance2 * glance;
          #if NUM_DIR_LIGHTS > 0
            float white = dot(directionalLights[0].color, PL_LUMA) * RECIPROCAL_PI;
          #else
            float white = 1.0;
          #endif
          // the sky in the slab; the sun in it held to a glow; and, looking low across it, the darker land that stands round
          vec3 sky = vec3(0.0);
          #ifdef USE_ENVMAP
            sky = getIBLRadiance(geometryViewDir, normal, material.roughness) * uEnv.y;
          #endif
          float bright = dot(sky, PL_LUMA), hold = uGlare.x * white, soft = max(uGlare.y * white, 1e-5);
          if (bright > hold) sky *= (hold + soft * log(1.0 + (bright - hold) / soft)) / bright;
          sky *= mix(uLand, vec3(1.0), smoothstep(uSkyline.x, uSkyline.y, down));
          // what stands on the slab, over that
          vec4 standing = vec4(0.0);
          #ifdef PLINTH_MIRROR
            if (vPlMirror.w > 0.0 && uMirrorNear > 0.0) standing = plMirror(vPlMirror.xy / vPlMirror.w, uPolish.z) * uMirrorNear;
          #endif
          vec3 mirrored = sky * (1.0 - standing.a) + standing.rgb;
          mirrored = mix(vec3(dot(mirrored, PL_LUMA)), mirrored, uEnv.z);
          reflectedLight.indirectSpecular = mirrored * fresnel * uPolish.x * (1.0 - uCrackMatt * plCrack);
          reflectedLight.directSpecular = vec3(0.0);                              // (the sun's own glint is the sun in that picture of the sky)
        }`);
  };

  return {
    material,
    uniforms,
    uEnv,
    uMirrorNear,
    tint,
    mirror,
    dispose() {
      material.dispose();
      tex.map.dispose();
      tex.cracks.dispose();
      mirror?.dispose();
    },
  };
}
