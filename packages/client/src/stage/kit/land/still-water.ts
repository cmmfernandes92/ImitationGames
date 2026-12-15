import * as THREE from "three";
import { bakeSurroundData } from "./recipes/still-water.ts";

/**
 * Still, clear water: a pond, the sibling of `water.ts` for water that is looked into and that mirrors what stands
 * round it. Seen from above it is clear, its bed showing through and taking the water's colour with depth; seen from
 * low down it is a mirror. What it mirrors is the sky, and whatever stands round it, looked up along the mirrored line
 * of sight in a map made once (`bakeSurround`: how high things stand at each point of the ground, and their colour).
 * The sun's glint on it is the sun's own. Geometry: as `water.ts` (`waterGeometry`); only aDepth is read.
 */

/** The map of what stands round, and where it lies. */
export interface Surround {
  readonly map: THREE.Texture | null;
  /** The ground the map covers, [x0, z0, x1, z1], in the frame it was made in. */
  readonly box: readonly [number, number, number, number];
  /** That frame in the world: turned `turn` radians and scaled by `scale`. */
  readonly turn: number;
  readonly scale: number;
  /** Metres: the height a full alpha stands for. */
  readonly top: number;
  /** Metres: how far along the mirrored line it looks. */
  readonly reach?: number;
  readonly steps?: number;
  /** Metres from the eye over which what stands round fades out of the mirror: far off it is a strip of sky. */
  readonly far?: readonly [number, number];
  /** How much of the sky it gives back at the least from twice that far off, whatever the eye's height. */
  readonly sheen?: number;
}

/** A still water's look. */
export interface StillWaterOptions {
  readonly name?: string;
  /** Its detail texture (`rippleDetail`). */
  readonly ripple: THREE.Texture;
  /** The water's own colour, little and much of it. */
  readonly shallow?: THREE.ColorRepresentation; readonly deep?: THREE.ColorRepresentation;
  /** How fast it takes that colour and hides its bed, per metre of water crossed. */
  readonly fall?: number;
  /** The depth, metres, at which it has faded in from nothing at its shore. */
  readonly edge?: number;
  /** Ripples per metre. */
  readonly scale?: number;
  /** How far its surface leans. */
  readonly strength?: number;
  readonly speed?: number;
  readonly rough?: number;
  /** How much of the sun. */
  readonly glint?: number;
  /** How much of the sky. */
  readonly mirror?: number;
  /** How much light its own colour gives back. */
  readonly body?: number;
  /** [from, to, strength]: where a breath of air ruffles it (a 0–1 noise cut between `from` and `to`), and how far its surface leans there. */
  readonly ruffle?: readonly [number, number, number];
  readonly surround?: Surround | null;
}

/**
 * The still water's material. `userData.uniforms` holds what a place drives: `uWaterTime`; `uSkyAll` (the light of
 * the whole sky, which ruffled water gives back); `uAround` (the light on what stands round, in its own shade);
 * `uFront` (the sun's light on it with the sun behind the eye); `uThrough` (the sun's light through its leaves, toward
 * the sun); `uSunWay` (the way to the sun on the ground); `uMirrored` (0–1: how much of what stands round shows); `uGlow`.
 */
export function stillWaterMaterial({ name = "still-water", ripple, shallow = "#8fb8a0", deep = "#12403a", fall = 0.75, edge = 0.025,
  scale = 0.6, strength = 0.05, speed = 0.5, rough = 0.06, glint = 1, mirror = 1, body = 1, ruffle = [2, 3, 0], surround = null }: StillWaterOptions): THREE.MeshPhysicalMaterial {
  const S: Surround = surround ?? { map: null, box: [0, 0, 1, 1], turn: 0, scale: 1, top: 16, reach: 24, steps: 14 };
  const uniforms = {
    uRipple: { value: ripple }, uWaterTime: { value: 0 }, uGlow: { value: 0 },
    uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) },
    uWater: { value: new THREE.Vector4(fall, edge, body, glint) },
    uWave: { value: new THREE.Vector3(scale, strength, speed) }, uRuffle: { value: new THREE.Vector3(...ruffle) },
    uSurround: { value: S.map }, uBox: { value: new THREE.Vector4(...S.box) },
    uFrame: { value: new THREE.Vector4(Math.cos(S.turn), Math.sin(S.turn), 1 / S.scale, S.top * S.scale) },
    uReach: { value: (S.reach ?? 24) * S.scale }, uMirrored: { value: S.map ? 1 : 0 },
    uSkyAll: { value: new THREE.Color(0.5, 0.6, 0.8) }, uAround: { value: new THREE.Color(0.2, 0.2, 0.2) }, uFront: { value: new THREE.Color(0, 0, 0) }, uThrough: { value: new THREE.Color(0, 0, 0) }, uSunWay: { value: new THREE.Vector2(0, -1) },
    uFar: { value: new THREE.Vector3((S.far?.[0] ?? 1e5) * S.scale, (S.far?.[1] ?? 2e5) * S.scale, S.sheen ?? 0) },
  };
  const material = new THREE.MeshPhysicalMaterial({ name, roughness: rough, metalness: 0, ior: 1.333, transparent: true, premultipliedAlpha: true, depthWrite: false, envMapIntensity: mirror });
  material.userData.uniforms = uniforms;
  const steps = Math.round(S.steps ?? 14);
  material.defines = { ...material.defines, WATER_STEPS: steps };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute float aDepth;
        varying vec3 vWaterPos; varying float vDepth;`)
      .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
        vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vDepth = aDepth;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D uRipple; uniform sampler2D uSurround; uniform float uWaterTime; uniform float uGlow; uniform vec3 uShallow; uniform vec3 uDeep;
        uniform vec4 uWater; uniform vec3 uWave; uniform vec3 uRuffle; uniform vec4 uBox; uniform vec4 uFrame; uniform float uReach; uniform float uMirrored;
        uniform vec3 uSkyAll; uniform vec3 uAround; uniform vec3 uFront; uniform vec3 uThrough; uniform vec2 uSunWay; uniform vec3 uFar;
        varying vec3 vWaterPos; varying float vDepth;
        vec2 waterLean; float waterBody; float waterMirror; float waterTouched;
        // what stands at a point of the ground (the world's x and z): its colour, and how high (metres, in the world)
        vec4 standsAt(vec2 at) {
          vec2 local = vec2(at.x * uFrame.x + at.y * uFrame.y, -at.x * uFrame.y + at.y * uFrame.x) * uFrame.z;
          vec2 uv = (local - uBox.xy) / (uBox.zw - uBox.xy);
          vec4 s = texture2D(uSurround, uv);
          float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          return vec4(s.rgb * s.rgb, s.a * uFrame.w * inside);   // (its colours are kept as their roots)
        }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        {
          vec2 at = vWaterPos.xz * uWave.x;
          float t = uWaterTime * uWave.z;
          vec3 fine = texture2D(uRipple, at * 2.3 + t * vec2(0.021, -0.016)).rgb;
          vec3 slow = texture2D(uRipple, at * 0.9 - t * vec2(0.012, 0.017)).rgb;
          vec3 wide = texture2D(uRipple, at * 0.31 + t * vec2(0.006, 0.004)).rgb;
          waterLean = ((fine.rg - 0.5) * 0.5 + (slow.rg - 0.5) + (wide.rg - 0.5) * 0.8) * uWave.y;
          // where a breath of air touches it, it is ruffled: patches of small quick ripples, which drift
          float touched = smoothstep(uRuffle.x, uRuffle.y, texture2D(uRipple, at * 0.05 + t * vec2(0.0035, 0.0022)).b) * step(0.0001, uRuffle.z);
          waterTouched = touched;
          vec3 chop = texture2D(uRipple, at * 5.1 + t * vec2(0.11, 0.07)).rgb, chop2 = texture2D(uRipple, at * 8.3 - t * vec2(0.08, 0.13)).rgb;
          waterLean += ((chop.rg - 0.5) + (chop2.rg - 0.5) * 0.6) * uRuffle.z * touched;
          // the eye's line through the water: the lower the eye, the more water it crosses on its way to the bed
          vec3 toEye = normalize(cameraPosition - vWaterPos);
          float sinT = sqrt(max(0.0, 1.0 - toEye.y * toEye.y)) / 1.333, path = max(vDepth, 0.0) / sqrt(1.0 - sinT * sinT);
          waterBody = 1.0 - exp(-path * uWater.x);
          diffuseColor.rgb = mix(uShallow, uDeep, 1.0 - exp(-path * uWater.x * 0.8));
        }`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(normal + mat3(viewMatrix) * vec3(-waterLean.x, 0.0, -waterLean.y));`)
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          // a mirror, the more of one the lower the eye
          float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          waterMirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
          // seen from far off it is a sheet of light, from whatever height: so much of the sky it gives back at the least
          float farOff = length(cameraPosition - vWaterPos);
          waterMirror = max(waterMirror, uFar.z * smoothstep(uFar.x, uFar.y * 2.0, farOff));
          // what stands round it, along the mirrored line of sight
          vec3 nW = inverseTransformDirection(normal, viewMatrix), back = reflect(-normalize(cameraPosition - vWaterPos), nW);
          float run = max(length(back.xz), 1e-3), climb = max(back.y, 0.004) / run;
          vec2 way = back.xz / run;
          float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          float hit = 0.0, hit0 = 0.0; vec3 seen = vec3(0.0);
          // (not beyond where it has faded out of the mirror altogether: there is nothing to look for)
          if (uMirrored > 0.0 && farOff < uFar.y) {
            for (int i = 0; i < WATER_STEPS; i++) {
              float f = (float(i) + jitter) / float(WATER_STEPS), s = uReach * f * (0.25 + 0.75 * f);
              vec4 there = standsAt(vWaterPos.xz + way * s);
              float over = there.a - (vWaterPos.y + climb * s);
              float a = smoothstep(0.0, 0.12 + 0.05 * s, over) * (1.0 - hit);
              seen += there.rgb * a; hit += a;
            }
          }
          hit0 = hit;
          // lit as the hour lights it: in its own shade toward the sun, but for the light that comes through leaves; in the sun the other way
          float toSun = dot(way, uSunWay);
          vec3 light = uAround + uFront * max(-toSun, 0.0) + uThrough * pow(max(toSun, 0.0), 2.0);
          // far off, a still water is a strip of sky: what stands round it fades out of its mirror with distance
          hit *= uMirrored * (1.0 - smoothstep(uFar.x, uFar.y, farOff));
          reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1.0 - hit) + seen / max(hit0, 1e-4) * hit * light * waterMirror;
          // ruffled water is no mirror: it gives back the light of the whole sky, pale
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, uSkyAll * waterMirror, 0.8 * waterTouched);
          reflectedLight.directSpecular *= uWater.w;
        }`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        {
          // what comes from the water itself, and how much of what lies under it is hidden: by its mirror, and by its own colour
          float edge = smoothstep(0.0, uWater.y, vDepth);
          vec3 own = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * uWater.z * waterBody * (1.0 - waterMirror);
          vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
          outgoingLight = (own + mirrored + diffuseColor.rgb * uGlow * waterBody) * edge;
          gl_FragColor = vec4(outgoingLight, (1.0 - (1.0 - waterMirror) * (1.0 - waterBody)) * edge);
        }`)
      .replace("#include <fog_fragment>", /* glsl */ `
        #ifdef USE_FOG
          // (as three's own, but for a colour already multiplied by how much of it there is: clear water takes little of the fog)
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor);
        #endif`)
      .replace("#include <premultiplied_alpha_fragment>", "");   // (it is given out already multiplied)
  };
  material.customProgramCacheKey = () => `still-water|${String(material.defines?.WATER_STEPS)}`;
  return material;
}

/** The map of what stands round a still water, being made. Heights in the map's own frame, colours linear. */
export interface SurroundMap {
  readonly texture: THREE.DataTexture;
  readonly box: readonly [number, number, number, number];
  readonly top: number;
  /** Metres a texel covers. */
  readonly cell: number;
  /** A thing standing at (x, z): a disc of ground `radius` across from its middle, `height` high, colour `c`. */
  stamp(x: number, z: number, radius: number, height: number, c: readonly [number, number, number]): void;
  /** The land itself, where it stands over `level` and nothing stands higher on it. `colourAt` writes into `out`. */
  land(heightAt: (x: number, z: number) => number, colourAt: (x: number, z: number, out: [number, number, number]) => void, level?: number): void;
  /** After the last stamp: softened a little (a crown is no hard-edged disc), and written. */
  commit(): THREE.DataTexture;
}

/** Starts the map of what stands round the water: heights and colours on a grid `size` across the box's longer side. */
export function bakeSurround({ box, size = 384, top = 16 }: { box: readonly [number, number, number, number]; size?: number; top?: number }): SurroundMap {
  const baker = bakeSurroundData({ box, size, top });
  const data = new Uint8Array(baker.width * baker.height * 4);
  const texture = new THREE.DataTexture(data, baker.width, baker.height, THREE.RGBAFormat);
  texture.name = "surround";
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return {
    texture,
    box,
    top,
    cell: baker.cell,
    stamp: baker.stamp,
    land: baker.land,
    commit() {
      data.set(baker.commit());
      texture.needsUpdate = true;
      return texture;
    },
  };
}
