import * as THREE from "three";
import { rng } from "./rng.ts";

/* ------------------------------------------------------------------ *
 * Height fog with drifting banks and moon in-scatter.
 *
 * Replaces three's fog chunks on every fogged material:
 *  - density falls off exponentially with height, so the ground drowns
 *    and treetops / ridgelines rise out of it (integrated analytically)
 *  - the first stretch of each view ray is sampled through a tiling 3D
 *    noise volume that drifts with the wind → rolling banks, not a wall
 *  - fog colour leans toward the moon colour as the view turns to it
 *
 * The sky dome runs the same GLSL, so geometry dissolves into the sky
 * with no seam at the horizon.
 * ------------------------------------------------------------------ */

export const PARS = /* glsl */ `
uniform sampler3D uFogNoise;
uniform float uFogTime;
uniform vec3  uFogMoonDir;   // unit vector toward the moon
uniform vec3  uFogBase;      // fog colour facing away from the moon
uniform vec3  uFogGlow;      // fog colour facing the moon
uniform float uFogDensity;   // tall layer: extinction per unit at uFogFloor
uniform float uFogFalloff;   // tall layer: height falloff (1/units)
uniform float uFogPool;      // ground pool: knee-high mist, same floor
uniform float uFogPoolFalloff;
uniform float uFogFloor;
uniform float uFogHaze;      // thin uniform haze on top, keeps far ridges soft
uniform float uFogBreakup;   // 0 = smooth layer, 1 = full banks
uniform float uFogBankRange; // how far along the ray the banks are sampled
uniform vec3  uFogWind;

vec3 fogTint(vec3 rd) {
  float mu = max(dot(rd, uFogMoonDir), 0.0);
  float g = 0.45 * pow(mu, 10.0) + 0.55 * pow(mu, 60.0);
  return mix(uFogBase, uFogGlow, clamp(g, 0.0, 1.0)) + uFogGlow * 0.7 * pow(mu, 380.0);
}

// optical depth of one exponential height layer from ro along rd for dist
float fogLayer(float density, float falloff, vec3 ro, vec3 rd, float dist) {
  float a = density * exp(-falloff * (ro.y - uFogFloor));
  float dy = rd.y * falloff;
  return a * (abs(dy) > 1e-4 ? (1.0 - exp(min(-dy * dist, 60.0))) / dy : dist);
}
float fogOptical(vec3 ro, vec3 rd, float dist) {
  return fogLayer(uFogDensity, uFogFalloff, ro, rd, dist)
       + fogLayer(uFogPool, uFogPoolFalloff, ro, rd, dist)
       + uFogHaze * dist;
}

// density-weighted bank noise over the near stretch of the ray (~0.5 average)
float fogBanks(vec3 ro, vec3 rd, float len) {
  // interleaved gradient noise: evenly spread jitter, reads as fine grain rather than sand
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float acc = 0.0, wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 p = ro + rd * ((float(i) + jitter) / 6.0 * len);
    float y = max(p.y - uFogFloor, 0.0);
    float w = uFogDensity * exp(-uFogFalloff * y) + uFogPool * exp(-uFogPoolFalloff * y);
    float n = texture(uFogNoise, p * vec3(0.009, 0.03, 0.009) + uFogWind * uFogTime).r * 0.7
            + texture(uFogNoise, p * vec3(0.03, 0.08, 0.03) - uFogWind * uFogTime * 1.8).r * 0.3;
    acc += n * w; wsum += w;
  }
  return acc / max(wsum, 1e-4);
}

float fogAmount(vec3 ro, vec3 rd, float dist) {
  float len = min(dist, uFogBankRange);
  float near = fogOptical(ro, rd, len);
  float total = fogOptical(ro, rd, dist);
  float banks = smoothstep(0.32, 0.68, fogBanks(ro, rd, len)) * 2.0;
  return 1.0 - exp(-(near * mix(1.0, banks, uFogBreakup) + (total - near)));
}
`;

const V_PARS = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
// view matrix is rigid: world = Rᵀ (view − t), no per-vertex inverse needed
const V_MAIN = /* glsl */ `
#ifdef USE_FOG
  vFogWorld = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
#endif`;
const F_PARS = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorld;
  ${PARS}
#endif`;
const F_MAIN = /* glsl */ `
#ifdef USE_FOG
  vec3 fogRay = vFogWorld - cameraPosition;
  float fogDist = length(fogRay);
  vec3 fogRd = fogRay / max(fogDist, 1e-4);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint(fogRd), fogAmount(cameraPosition, fogRd, fogDist));
#endif`;

/** Tiling 3D value-noise volume: random voxels, box-blurred along each axis so trilinear reads smooth. */
export function noiseVolume(size = 32, seed = 3): THREE.Data3DTexture {
  const r = rng(seed);
  let a = Float32Array.from({ length: size ** 3 }, () => r());
  const idx = (x: number, y: number, z: number): number => ((z + size) % size) * size * size + ((y + size) % size) * size + ((x + size) % size);
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
    const b = new Float32Array(a.length);
    for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [dx, dy, dz] = axis;
      b[idx(x, y, z)] = ((a[idx(x - dx, y - dy, z - dz)] as number) + (a[idx(x, y, z)] as number) + (a[idx(x + dx, y + dy, z + dz)] as number)) / 3;
    }
    a = b;
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const data = Uint8Array.from(a, (v) => ((v - lo) / (hi - lo)) * 255);
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export interface HeightFogOptions {
  /** The direction the fog's glow comes from (toward the moon or sun). */
  readonly moonDir?: THREE.Vector3;
  readonly base?: THREE.ColorRepresentation;
  readonly glow?: THREE.ColorRepresentation;
  readonly density?: number;
  readonly falloff?: number;
  readonly pool?: number;
  readonly poolFalloff?: number;
  readonly floor?: number;
  readonly haze?: number;
  readonly breakup?: number;
  readonly bankRange?: number;
  readonly wind?: THREE.Vector3;
}

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Patch = (shader: Shader, renderer: THREE.WebGLRenderer) => void;

export type HeightFog = ReturnType<typeof makeHeightFog>;

/** Fogs made so far: each patches its materials under its own number. */
let fogs = 0;

export function makeHeightFog({
  moonDir = new THREE.Vector3(-0.3, 0.4, -0.86),
  base = 0x1d1a22,
  glow = 0x9a2018,
  density = 0.03,
  falloff = 0.08,
  pool = 0.09,
  poolFalloff = 0.55,
  floor = 0,
  haze = 0.004,
  breakup = 1,
  bankRange = 70,
  wind = new THREE.Vector3(0.004, 0.0006, 0.0022),
}: HeightFogOptions = {}) {
  /** Which fog patched a material (userData.fog). */
  const id = ++fogs;
  const uniforms = {
    uFogNoise:     { value: noiseVolume() },
    uFogTime:      { value: 0 },
    uFogMoonDir:   { value: moonDir.clone().normalize() },
    uFogBase:      { value: new THREE.Color(base) },
    uFogGlow:      { value: new THREE.Color(glow) },
    uFogDensity:   { value: density },
    uFogFalloff:   { value: falloff },
    uFogPool:      { value: pool },
    uFogPoolFalloff: { value: poolFalloff },
    uFogFloor:     { value: floor },
    uFogHaze:      { value: haze },
    uFogBreakup:   { value: breakup },
    uFogBankRange: { value: bankRange },
    uFogWind:      { value: wind },
  };

  // one shared callback → every patched material shares one program per type
  const patch = (shader: Shader): void => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <fog_pars_vertex>', V_PARS)
      .replace('#include <fog_vertex>', V_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <fog_pars_fragment>', F_PARS)
      .replace('#include <fog_fragment>', F_MAIN);
  };

  /**
   * Patches every fogged built-in material under `root`. Materials with their own shader edits
   * (userData.beforeCompile, as stone.ts makes) keep them; the fog runs after. A material another fog has
   * already patched (one shared between places) is cloned for this one, so each place keeps its own fog.
   */
  function apply(root: THREE.Object3D): void {
    const clones = new Map<THREE.Material, THREE.Material>();
    const own = (m: THREE.Material): THREE.Material => {
      if (!(m as THREE.MeshStandardMaterial).fog || (m as THREE.ShaderMaterial).isShaderMaterial) return m;
      const by = m.userData.fog as number | undefined;
      if (by !== undefined && by !== id) {
        let copy = clones.get(m);
        if (!copy) {
          copy = m.clone();
          copy.userData.beforeCompile = m.userData.beforeCompile; // (a clone copies userData as JSON: functions are lost)
          clones.set(m, copy);
        }
        m = copy;
      }
      if (m.userData.fog === id) return m;
      const edits = m.userData.beforeCompile as Patch | undefined;
      m.onBeforeCompile = edits ? (shader, renderer) => { edits(shader, renderer); patch(shader); } : patch;
      m.userData.fog = id;
      return m;
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
  }

  /** Sky dome resolving to the fog colour at the horizon, dark overhead. */
  function makeSky({ top = 0x060407, horizon = 0x140d12, radius = 420 }: { top?: THREE.ColorRepresentation; horizon?: THREE.ColorRepresentation; radius?: number } = {}): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { ...uniforms, uSkyTop: { value: new THREE.Color(top) }, uSkyHorizon: { value: new THREE.Color(horizon) } },
      vertexShader: /* glsl */ `varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vW;
        uniform vec3 uSkyTop; uniform vec3 uSkyHorizon;
        ${PARS}
        void main(){
          vec3 rd = normalize(vW - cameraPosition);
          vec3 sky = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.6, max(rd.y, 0.0)));
          vec3 c = mix(sky, fogTint(rd), 1.0 - exp(-fogOptical(cameraPosition, rd, 2000.0)));
          c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
    dome.name = 'sky';
    dome.userData.noAO = true;
    return dome;
  }

  return {
    uniforms,
    apply,
    makeSky,
    update(dt: number): void { uniforms.uFogTime.value += dt; },
  };
}
