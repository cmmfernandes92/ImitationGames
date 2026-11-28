import * as THREE from "three";
import { PARS as FOG_PARS, type HeightFog } from "../../../../stage/kit/fog.ts";

/* ------------------------------------------------------------------ *
 * Day and night for the village, as data.
 *
 *  night: the moon high behind the village (where it has always been),
 *         cold slate fog, broken cloud with moonlit edges, the windows
 *         and lamps carrying the warmth.
 *  day:   overcast: a heavy deck of grey cloud
 *         with one brighter patch where the sun is, soft light from
 *         behind, pale fog in the forest, the lamps still lit.
 *
 * Each setting is applied instantly (no tween), so it can be set
 * from any state.
 * ------------------------------------------------------------------ */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Colour = THREE.ColorRepresentation;

/** Everything day or night sets, or a point between them. */
export interface Light {
  readonly sky: { readonly top: Colour; readonly horizon: Colour };
  readonly clouds: { readonly dark: Colour; readonly lit: Colour; readonly cover: number; readonly glow: number; readonly fog: number };
  readonly lightDir: THREE.Vector3;
  readonly fog: { readonly base: Colour; readonly glow: Colour; readonly density: number; readonly falloff: number; readonly pool: number; readonly poolFalloff: number; readonly floor: number; readonly haze: number; readonly breakup: number; readonly bankRange: number };
  readonly hemi: readonly [Colour, Colour, number];
  readonly key: { readonly color: Colour; readonly intensity: number; readonly shadow: number };
  readonly fill: { readonly color: Colour; readonly intensity: number; readonly dir: THREE.Vector3 };
  readonly glow: { readonly window: number; readonly windowDim: number; readonly doorway: number; readonly lamp: number; readonly seam: number; readonly lampLight: number };
  readonly env: number;
  readonly smoke: { readonly color: Colour; readonly opacity: number };
  /** 1: the moon is up; 0: it is not; between: fading. */
  readonly moon: number;
  readonly post: { readonly exposure: number; readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number } };
}
export type LightName = "day" | "night";
export const MOON = V(-110, 84, -175);

export const LIGHTS: Readonly<Record<LightName, Light>> = {
  night: {
    sky: { top: 0x161a21, horizon: 0x353c47 },
    clouds: { dark: 0x0d1014, lit: 0x6b7789, cover: 0.55, glow: 0.7, fog: 0.3 },
    lightDir: MOON.clone().normalize(),
    fog: { base: 0x343b46, glow: 0x8a98ae, density: 0.011, falloff: 0.06, pool: 0.03, poolFalloff: 0.45, floor: -0.6, haze: 0.0016, breakup: 0.55, bankRange: 110 },
    hemi: [0x55627a, 0x1a1c21, 1.3],
    key: { color: 0xb8cbec, intensity: 1.5, shadow: 1 },
    fill: { color: 0x7d8fb0, intensity: 0.3, dir: V(70, 34, 95) },
    glow: { window: 2.6, windowDim: 1.0, doorway: 2.2, lamp: 3.2, seam: 5.0, lampLight: 16 },
    env: 0.55,
    smoke: { color: 0x666d78, opacity: 0.4 },
    moon: 1,
    post: { exposure: 1.1, bloom: { strength: 0.4, radius: 0.5, threshold: 0.85 } },
  },
  day: {
    sky: { top: 0x4f5359, horizon: 0x868a90 },
    clouds: { dark: 0x24272c, lit: 0xa8acb2, cover: 0.75, glow: 0.6, fog: 0.25 },
    lightDir: V(0.3, 0.5, -0.81).normalize(),
    fog: { base: 0x676b71, glow: 0x9da2a8, density: 0.012, falloff: 0.05, pool: 0.03, poolFalloff: 0.4, floor: -0.6, haze: 0.0022, breakup: 0.55, bankRange: 110 },
    hemi: [0xa7aeb6, 0x3a3936, 1.9],
    key: { color: 0xdfe2e6, intensity: 1.2, shadow: 0.45 },
    fill: { color: 0x9aa4b2, intensity: 0.3, dir: V(70, 34, 95) },
    glow: { window: 1.8, windowDim: 0.7, doorway: 1.4, lamp: 2.4, seam: 3.6, lampLight: 7 },
    env: 0.65,
    smoke: { color: 0x9a9ea5, opacity: 0.42 },
    moon: 0,
    post: { exposure: 1.0, bloom: { strength: 0.3, radius: 0.45, threshold: 0.85 } },
  },
};

/**
 * A preset part way from `a` to `b` (k = 0 → a, 1 → b), for the turn from day to night and back.
 * Colours and numbers blend, the light swings from one direction to the other, and the moon
 * becomes a fade (`moon`: 0..1) instead of a switch.
 */
export function mixLights(a: Light, b: Light, k: number): Light {
  const n = (x: number, y: number) => x + (y - x) * k;
  const c = (x: Colour, y: Colour) => new THREE.Color(x).lerp(new THREE.Color(y), k);
  const numbers = <T extends Readonly<Record<string, number>>>(x: T, y: T): T => Object.fromEntries(Object.keys(x).map((key) => [key, n(x[key] as number, y[key] as number)])) as T;
  const { base: baseA, glow: glowA, ...fogA } = a.fog, { base: baseB, glow: glowB, ...fogB } = b.fog;
  return {
    sky: { top: c(a.sky.top, b.sky.top), horizon: c(a.sky.horizon, b.sky.horizon) },
    clouds: { dark: c(a.clouds.dark, b.clouds.dark), lit: c(a.clouds.lit, b.clouds.lit), cover: n(a.clouds.cover, b.clouds.cover), glow: n(a.clouds.glow, b.clouds.glow), fog: n(a.clouds.fog, b.clouds.fog) },
    lightDir: a.lightDir.clone().lerp(b.lightDir, k).normalize(),
    fog: { ...numbers(fogA, fogB), base: c(baseA, baseB), glow: c(glowA, glowB) },
    hemi: [c(a.hemi[0], b.hemi[0]), c(a.hemi[1], b.hemi[1]), n(a.hemi[2], b.hemi[2])],
    key: { color: c(a.key.color, b.key.color), intensity: n(a.key.intensity, b.key.intensity), shadow: n(a.key.shadow, b.key.shadow) },
    fill: { color: c(a.fill.color, b.fill.color), intensity: n(a.fill.intensity, b.fill.intensity), dir: a.fill.dir.clone().lerp(b.fill.dir, k) },
    glow: numbers(a.glow, b.glow),
    env: n(a.env, b.env),
    smoke: { color: c(a.smoke.color, b.smoke.color), opacity: n(a.smoke.opacity, b.smoke.opacity) },
    moon: n(a.moon, b.moon),
    post: { exposure: n(a.post.exposure, b.post.exposure), bloom: numbers(a.post.bloom, b.post.bloom) },
  };
}

/**
 * Sky dome: a gradient, a deck of drifting cloud and a brightening toward the sun or moon,
 * fading into the height fog at the horizon (it runs the fog's own GLSL, so there is no seam).
 * `fog` is a makeHeightFog() instance; the clouds reuse its noise volume.
 */
export function makeCloudSky(fog: HeightFog, { radius = 420 } = {}) {
  const uniforms = {
    ...fog.uniforms,
    uSkyTop: { value: new THREE.Color() }, uSkyHorizon: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uCover: { value: 0.5 }, uGlow: { value: 0.5 }, uSkyFog: { value: 0.5 },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: /* glsl */ `varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      uniform vec3 uSkyTop, uSkyHorizon, uCloudDark, uCloudLit, uLightDir;
      uniform float uCover, uGlow, uSkyFog;
      ${FOG_PARS}
      float clouds(vec2 p) {
        return texture(uFogNoise, vec3(p * 0.09, 0.31)).r * 0.5
             + texture(uFogNoise, vec3(p * 0.23 + 3.1, 0.62)).r * 0.27
             + texture(uFogNoise, vec3(p * 0.55 + 7.7, 0.13)).r * 0.15
             + texture(uFogNoise, vec3(p * 1.3 + 1.3, 0.84)).r * 0.08;
      }
      void main() {
        vec3 rd = normalize(vW - cameraPosition);
        float up = max(rd.y, 0.0);
        float mu = max(dot(rd, uLightDir), 0.0);
        vec3 sky = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.6, up));
        sky += uCloudLit * uGlow * 0.5 * pow(mu, 6.0);

        // the deck: where the ray meets a high plane, streaked along the wind
        vec2 p = rd.xz / (up + 0.1);
        p = vec2(p.x * 0.7 + p.y * 0.25, p.y * 1.3) + uFogTime * vec2(0.012, 0.004);
        float n = clouds(p);
        float c = smoothstep(1.0 - uCover - 0.16, 1.0 - uCover + 0.2, n);
        float thick = smoothstep(0.42, 0.8, n);
        vec3 col = mix(uCloudLit, uCloudDark, thick);
        col += uCloudLit * uGlow * pow(mu, 5.0) * (1.0 - thick * 0.7);   // silvered round the light
        vec3 cOut = mix(sky, col, c * smoothstep(0.0, 0.14, up));

        cOut = mix(cOut, fogTint(rd), 1.0 - exp(-fogOptical(cameraPosition, rd, 1000.0) * uSkyFog));
        cOut += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(cOut, 1.0);
      }`,
  });
  const geo = new THREE.SphereGeometry(radius, 48, 24);
  const make = () => {
    const m = new THREE.Mesh(geo, material);
    m.name = 'sky';
    m.userData.noAO = true;
    m.frustumCulled = false;
    return m;
  };
  return {
    mesh: make(),
    /** A second dome for an environment-only scene (a mesh can only live in one scene). */
    envMesh: make(),
    set(L: Light): void {
      uniforms.uSkyTop.value.set(L.sky.top);
      uniforms.uSkyHorizon.value.set(L.sky.horizon);
      uniforms.uCloudDark.value.set(L.clouds.dark);
      uniforms.uCloudLit.value.set(L.clouds.lit);
      uniforms.uCover.value = L.clouds.cover;
      uniforms.uGlow.value = L.clouds.glow;
      uniforms.uSkyFog.value = L.clouds.fog;
      uniforms.uLightDir.value.copy(L.lightDir);
    },
  };
}

/** Hemisphere, a shadow-casting key (moon or sun) and a cool fill. */
export function makeLightRig({ reach = 50 } = {}) {
  const group = new THREE.Group();
  group.name = 'lights';
  const hemi = new THREE.HemisphereLight();
  const key = new THREE.DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 400 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.05;
  const fill = new THREE.DirectionalLight();
  group.add(hemi, key, key.target, fill);
  return {
    group,
    set(L: Light): void {
      hemi.color.set(L.hemi[0]);
      hemi.groundColor.set(L.hemi[1]);
      hemi.intensity = L.hemi[2];
      key.color.set(L.key.color);
      key.intensity = L.key.intensity;
      key.shadow.intensity = L.key.shadow;
      key.position.copy(L.lightDir).multiplyScalar(160);
      fill.color.set(L.fill.color);
      fill.intensity = L.fill.intensity;
      fill.position.copy(L.fill.dir);
    },
  };
}
