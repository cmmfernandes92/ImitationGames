import * as THREE from "three";
import { makeStoneMaterial, setStone, STONES, type StoneRecipe } from "./stone.ts";
import { softFalloff } from "./textures.ts";

/* ------------------------------------------------------------------ *
 * The orb: a floating stone sphere with two glowing slit eyes.
 *
 * Three independent parts, each swappable on a live orb:
 *   stone — the body material (any recipe from stone.js)
 *   eyes  — slits carved into the stone's height field, lit from
 *           inside, bleeding a little light into the stone around them
 *   float — the hover: slow bob, drift, a touch of jitter, wobble,
 *           and a gaze that turns the face toward a target
 *
 * The face looks down local +Z. Eye geometry is in angles on the
 * sphere (radians), so it holds for any orb radius.
 * ------------------------------------------------------------------ */

/** A pair of slit eyes: angles are radians on the sphere, so they hold for any orb radius. */
export interface EyeSpec {
  readonly color: string;
  readonly core: string;
  readonly intensity: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly length: number;
  readonly width: number;
  readonly tilt: number;
  readonly depth: number;
  readonly bleed: number;
  readonly bleedRadius: number;
  readonly clear?: number;
  readonly calm?: number;
  readonly glow?: number;
  readonly light: { readonly color: string; readonly intensity: number; readonly distance: number };
}

/** How an orb hovers. */
export interface FloatSpec {
  readonly height: number;
  readonly bob: number;
  readonly bobPeriod: number;
  readonly drift: number;
  readonly driftRate: number;
  readonly jitter: number;
  readonly jitterRate: number;
  readonly wobble: number;
  readonly gazeTurn: number;
  readonly blinkEvery: readonly [number, number];
  readonly blinkTime: number;
}

export interface OrbOptions {
  readonly stone?: StoneRecipe;
  readonly eyes?: EyeSpec;
  readonly float?: FloatSpec;
  readonly radius?: number;
  /** Lay a soft blob shadow on the ground under the orb. */
  readonly shadow?: boolean;
  /** Give the eyes a real point light (off where a place already lights its orbs). */
  readonly light?: boolean;
  readonly seed?: number;
  readonly hq?: boolean;
  /**
   * A unit sphere to draw the body with, shared by many orbs: a place that draws far orbs coarser swaps
   * `body.geometry` itself, and disposes what it made. Absent: the orb's own fine sphere.
   */
  readonly sphere?: THREE.BufferGeometry;
}

export type Orb = ReturnType<typeof makeOrb>;

export const EYES: { readonly ember: EyeSpec } = {
  /** Warm candle-core slits, as in the Pearl reference. */
  ember: {
    color: '#ff9a3c', core: '#fff1d6', intensity: 3.5,
    yaw: 0.27, pitch: -0.16, length: 0.24, width: 0.022, tilt: 0,
    depth: 0.012, bleed: 0.25, bleedRadius: 0.04,
    clear: 0,                    // keep the stone's veins this far (radians) from the slits; 0 = they run right through
    calm: 0,                     // keep the whole face this calm: radius (radians) around it where the stone's busy features fade
    glow: 0.012,                  // eye light seeping through the whole stone (reads pale in the dark)
    light: { color: '#ffb066', intensity: 0.05, distance: 2.5 },
  },
};

export const FLOAT: FloatSpec = {
  height: 0.1,                 // gap between the orb's underside and the ground
  bob: 0.035, bobPeriod: 3.6,   // slow breathing rise and fall
  drift: 0.02, driftRate: 0.11,  // lazy wander in all three axes
  jitter: 0.0035, jitterRate: 7,  // fine tremor
  wobble: 0.035,                 // tilt, radians
  gazeTurn: 1.6,                 // how quickly the face follows its gaze target (1/s)
  blinkEvery: [3, 9],            // seconds between blinks
  blinkTime: 0.16,
};

const EYE_GLSL = /* glsl */ `
uniform vec3 uEyeColor, uEyeCore;
uniform vec4 uEyeShape;   // yaw, pitch, half length, half width (radians)
uniform vec4 uEyeGlow;    // open, intensity, bleed, bleed radius
uniform vec4 uEyeCut;     // depth (object units), tilt, glow through the stone, clear radius
uniform float uEyeCalm;   // face-calm radius (radians)

// signed distance (radians) to the nearest slit; along = −1..1 down the slit
float eyeDist(vec3 p, out float along) {
  vec3 n = normalize(p);
  vec2 a = vec2(atan(n.x, n.z), asin(clamp(n.y, -1.0, 1.0)));
  a.x = abs(a.x);                                  // mirror: one slit describes both
  vec2 d = a - uEyeShape.xy;
  float c = cos(uEyeCut.y), s = sin(uEyeCut.y);
  d = vec2(c * d.x - s * d.y, s * d.x + c * d.y);
  float open = uEyeGlow.x;
  float L = uEyeShape.z * open;
  along = d.y / max(uEyeShape.z, 1e-4);
  d.y -= clamp(d.y, -L, L);
  return length(d) - uEyeShape.w * mix(0.35, 1.0, open);
}
float inlayClear(vec3 p) {
  float c = 0.0;
  if (uEyeCut.w > 0.0) {
    float along;
    c = 1.0 - smoothstep(uEyeCut.w * 0.4, uEyeCut.w, eyeDist(p, along));
  }
  if (uEyeCalm > 0.0) {
    // the face: centred between the eyes, a soft cap around it
    vec3 face = vec3(0.0, sin(uEyeShape.y), cos(uEyeShape.y));
    float ang = acos(clamp(dot(normalize(p), face), -1.0, 1.0));
    c = max(c, 1.0 - smoothstep(uEyeCalm * 0.55, uEyeCalm, ang));
  }
  return c;
}
float inlayHeight(vec3 p) {
  float along;
  float d = eyeDist(p, along);
  // a cut with a soft lip: the bevel is what catches the key light
  return -uEyeCut.x * (1.0 - smoothstep(0.0, uEyeShape.w * 1.1, d));
}
void inlayShade(vec3 p, inout vec3 albedo, inout float rough, inout vec3 emit) {
  float along;
  float d = eyeDist(p, along);
  float aa = fwidth(d);
  float inside = 1.0 - smoothstep(-aa, aa, d);
  float w = uEyeShape.w;
  float core = smoothstep(0.15, 0.95, -d / w);
  float ends = 1.0 - 0.35 * smoothstep(0.6, 1.0, abs(along));   // tips run a little cooler
  vec3 hot = mix(uEyeColor, uEyeCore, core) * uEyeGlow.y * ends;
  float lip = (1.0 - smoothstep(0.0, w * 1.2, d)) * (1.0 - inside);
  albedo *= mix(1.0, 0.55, lip);                                // shadowed lip of the cut
  albedo = mix(albedo, albedo * 0.1, inside);
  rough = mix(rough, 1.0, inside);
  float bleed = uEyeGlow.z * exp(-max(d, 0.0) / max(uEyeGlow.w, 1e-4)) * (1.0 - inside);
  float pale = dot(albedo, vec3(0.3, 0.55, 0.15));               // pale stone lets more light through
  float through = uEyeCut.z * pale * pale * 4.0;                // cracks and pores stay dark
  emit += (hot * inside + uEyeColor * bleed * (0.25 + pale) + mix(uEyeColor, uEyeCore, 0.5) * through * (1.0 - inside)) * uEyeGlow.x;
}
`;

function eyeUniforms() {
  return {
    uEyeColor: { value: new THREE.Color() }, uEyeCore: { value: new THREE.Color() },
    uEyeShape: { value: new THREE.Vector4() }, uEyeGlow: { value: new THREE.Vector4(1, 1, 0, 0.05) },
    uEyeCut: { value: new THREE.Vector4() }, uEyeCalm: { value: 0 },
  };
}

/** A random time in [lo, hi] seconds. */
const randomIn = ([lo, hi]: readonly [number, number]): number => lo + Math.random() * (hi - lo);

/** Smooth 1D value noise in −1..1, seeded; cheap enough to sample many per frame. */
function noise1(seed: number): (t: number) => number {
  const h = (i: number): number => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  return (t: number) => {
    const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
    return h(i) * (1 - u) + h(i + 1) * u;
  };
}

/** Soft dark disc for the ground under the orb (the orb moves; baked shadows wouldn't). */
function makeBlobShadow() {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: softFalloff(), color: 0x000000, transparent: true, depthWrite: false, opacity: 0.6 })
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  m.userData.noAO = true;
  m.userData.noRays = true;
  return m;
}

/**
 * makeOrb({ stone, eyes, float, radius, shadow, light, hq })
 *   shadow: lay a soft blob shadow on the ground under the orb
 *   light:  give the eyes a real point light (off where a scene already lights the orbs:
 *           every point light costs every lit pixel in the scene)
 * Returns { group, body, eyeLight, update(dt), setStone(recipe), setEyes(spec), lookAt(v), blink() }
 */
export function makeOrb({ stone = STONES.pearl, eyes = EYES.ember, float = FLOAT, radius = 0.75, shadow = true, light = true, seed = 1, hq = false, sphere }: OrbOptions = {}) {
  const group = new THREE.Group();       // origin = the spot on the ground the orb hovers over
  group.name = 'orb';
  const hover = new THREE.Group();       // animated offset + orientation
  group.add(hover);

  const eu = eyeUniforms();
  const mat = makeStoneMaterial(stone, { hq, inlay: { name: 'orb-eyes', uniforms: eu, glsl: EYE_GLSL } });
  const own = !sphere;
  const body = new THREE.Mesh(sphere ?? new THREE.SphereGeometry(1, 160, 120), mat);
  body.scale.setScalar(radius);
  body.castShadow = false;               // static shadow maps in the scenes; blob + eye light instead
  body.receiveShadow = true;
  body.name = 'orb-body';
  hover.add(body);

  const eyeLight = new THREE.PointLight(0xffffff, 1, 3, 2);
  eyeLight.position.set(0, -1.0 * radius, radius * 1.1);   // out under the chin: lights the ground ahead, barely the orb itself
  if (light) hover.add(eyeLight);

  const blob = shadow ? makeBlobShadow() : null;
  if (blob) { blob.position.y = 0.004; group.add(blob); }

  let shown = true;
  let eyeSpec = eyes;
  function setEyes(e: EyeSpec): void {
    eyeSpec = e;
    eu.uEyeColor.value.set(e.color);
    eu.uEyeCore.value.set(e.core);
    eu.uEyeShape.value.set(e.yaw, e.pitch, e.length, e.width);
    eu.uEyeGlow.value.set(eu.uEyeGlow.value.x, e.intensity, e.bleed, e.bleedRadius);
    eu.uEyeCut.value.set(e.depth, e.tilt, e.glow ?? 0, e.clear ?? 0);
    eu.uEyeCalm.value = e.calm ?? 0;
    eyeLight.color.set(e.light.color);
    eyeLight.intensity = shown ? e.light.intensity : 0;
    eyeLight.distance = e.light.distance;
  }
  setEyes(eyes);

  /** Shows or hides the orb without toggling its group or light (keeping the scene's light count unchanged). */
  function setVisible(on: boolean): void {
    shown = on;
    body.visible = on;
    if (blob) blob.visible = on;
    eyeLight.intensity = on ? eyeSpec.light.intensity * (0.15 + 0.85 * eu.uEyeGlow.value.x) : 0;
  }

  // ---- float ----
  const noises = Array.from({ length: 9 }, (_, i) => noise1(seed * 13.7 + i));
  const n = (i: number, at: number): number => (noises[i] as (t: number) => number)(at);
  let t = Math.random() * 100;
  let nextBlink = randomIn(float.blinkEvery), blinkT = -1;   // first blink on its own clock too
  const gaze = new THREE.Vector3(0, 0, 1e5);
  let hasGaze = false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wp = new THREE.Vector3();
  const _wobble = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);

  function update(dt: number): void {
    const f = float;
    t += dt;
    const bob = Math.sin((t / f.bobPeriod) * Math.PI * 2) * f.bob;
    const d = t * f.driftRate, j = t * f.jitterRate;
    hover.position.set(
      n(0, d) * f.drift + n(3, j) * f.jitter,
      radius + f.height + bob + n(1, d + 50) * f.drift * 0.5 + n(4, j + 50) * f.jitter,
      n(2, d + 90) * f.drift + n(5, j + 90) * f.jitter,
    );

    // face the gaze target (in world space), then add the wobble on top
    if (hasGaze) {
      hover.getWorldPosition(_wp);
      _m.lookAt(gaze, _wp, _up);               // +Z toward the target
      _q.setFromRotationMatrix(_m);
      group.getWorldQuaternion(_pq).invert();
      _q.premultiply(_pq);
    } else _q.identity();
    const w = f.wobble;
    _wobble.setFromEuler(_e.set(n(6, d * 1.3) * w, n(7, d * 1.1 + 20) * w * 0.6, n(8, d * 1.2 + 40) * w));
    _q.multiply(_wobble);
    hover.quaternion.slerp(_q, 1 - Math.exp(-f.gazeTurn * dt));

    // blink: slits pinch shut and the light dips with them
    nextBlink -= dt;
    if (nextBlink <= 0 && blinkT < 0) blinkT = 0;
    let open = 1;
    if (blinkT >= 0) {
      blinkT += dt;
      const k = blinkT / f.blinkTime;
      open = k < 1 ? Math.abs(1 - 2 * k) : 1;   // 1 → 0 → 1
      if (k >= 1) { blinkT = -1; nextBlink = randomIn(f.blinkEvery); }
    }
    open = Math.pow(open, 0.6);
    eu.uEyeGlow.value.x = open;
    eyeLight.intensity = shown ? eyeSpec.light.intensity * (0.15 + 0.85 * open) : 0;

    if (blob) {
      const lift = hover.position.y - radius;    // underside above the ground
      const s = radius * (1.5 + lift * 1.2);
      blob.scale.set(s, s, 1);
      blob.position.x = hover.position.x;
      blob.position.z = hover.position.z;
      blob.material.opacity = THREE.MathUtils.clamp(0.75 - lift * 0.6, 0.2, 0.75);
    }
  }

  return {
    group, body, hover, eyeLight, material: mat, radius,
    /** How high its middle floats over the group's origin, at rest: a nameplate stands there. */
    rest: radius + float.height,
    update,
    setStone: (s: StoneRecipe) => setStone(mat, s),
    setEyes,
    setVisible,
    /** Turn the face toward a point in the world, or (null) let it rest. */
    lookAt(v: THREE.Vector3 | null): void { if (v) { gaze.copy(v); hasGaze = true; } else hasGaze = false; },
    blink() { nextBlink = 0; },
    get eyes() { return eyeSpec; },
    /** Frees the orb's own geometry and materials (a shared sphere and the blob's falloff texture stay). */
    dispose(): void {
      if (own) body.geometry.dispose();
      mat.dispose();
      if (blob) {
        blob.geometry.dispose();
        (blob.material as THREE.Material).dispose();
      }
    },
  };
}
