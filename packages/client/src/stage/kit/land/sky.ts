import * as THREE from "three";

/**
 * An open sky: one dome with a colour overhead, another at the horizon, the land's own below it, the sun (or the
 * moon) as a disc with light round it, and stars when it is dark enough. All of it is uniforms, so an hour is only
 * numbers. A photographed sky (2:1, linear) can stand in for the drawn one.
 */

/** The way toward the sun, from degrees: azimuth clockwise from north (north is −z, east +x), elevation above the horizon. */
export function sunDirection(azimuth: number, elevation: number): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);   // it goes where the eye goes
  gl_Position = p;
}`;

const FRAG = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor;
uniform float uSunSize, uGlow, uStars, uPicture, uTurn, uGain, uSunLeft, uLow;
uniform sampler2D tPicture;
uniform vec3 uTint;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0), down = clamp(-d.y, 0.0, 1.0);
  vec3 col = d.y >= 0.0 ? mix(uHorizon, uZenith, sqrt(up)) : mix(uHorizon, uGround, 1.0 - exp(-down * 14.0));
  if (uPicture > 0.5) {
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + uTurn, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    col = texture2D(tPicture, uv).rgb * uGain * uTint;
    col *= 1.0 - uLow * exp(-d.y * d.y * 90.0);
  }
  float toSun = max(dot(d, uSunDir), 0.0);
  float edge = cos(uSunSize);
  float disc = smoothstep(edge, edge + (1.0 - edge) * 0.25, toSun);
  float t2 = toSun * toSun, t8 = t2 * t2 * t2 * t2, t64 = t8 * t8 * t8 * t8 * t8 * t8 * t8 * t8;
  float above = smoothstep(-0.04, 0.02, d.y);
  col += uSunColor * (disc * 9.0 + uGlow * (0.7 * t64 + 0.14 * t8)) * above * (uPicture > 0.5 ? uSunLeft : 1.0);
  // stars: one in a few hundred cells of the sky, steadier toward the top
  vec3 at = d * 420.0, cell = floor(at);
  float star = step(0.994, hash(cell)) * hash(cell + 7.0) * (1.0 - smoothstep(0.05, 0.42, length(fract(at) - 0.5)));
  col += vec3(0.85, 0.9, 1.0) * star * uStars * smoothstep(0.03, 0.35, d.y);
  gl_FragColor = vec4(min(col, vec3(24.0)), 1.0);
}`;

/** An hour of the drawn sky. `gain` lifts the sky's colours (the tone mapping dulls a sky); `sunSize` is radians; `glow` the light round the sun; `stars` 0–1. */
export interface SkyHour {
  readonly zenith: THREE.ColorRepresentation; readonly horizon: THREE.ColorRepresentation; readonly ground: THREE.ColorRepresentation;
  readonly gain?: number;
  readonly sunDir: THREE.Vector3; readonly sunColor: THREE.ColorRepresentation;
  readonly sunSize?: number; readonly glow?: number; readonly stars?: number;
}

/** How a photographed sky is shown: turned `turn` radians about the upright, its light times `gain` and `tint`; `sun`, how much of the drawn sun and its glow stays; `low`, how much of the light along the horizon is taken away (a town's, at night). */
export interface SkyPicture { readonly turn?: number; readonly gain?: number; readonly sun?: number; readonly tint?: THREE.ColorRepresentation; readonly low?: number }

/** A sky dome `radius` metres across: `{ mesh, uniforms, set(hour), picture(texture), backdrop(), dispose }`. */
export function makeSky({ radius = 400 }: { radius?: number } = {}) {
  const uniforms = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
    uSunSize: { value: 0.03 }, uGlow: { value: 1 }, uStars: { value: 0 },
    tPicture: { value: null as THREE.Texture | null }, uPicture: { value: 0 }, uTurn: { value: 0 }, uGain: { value: 1 }, uSunLeft: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uLow: { value: 0 },
  };
  const geometry = new THREE.SphereGeometry(radius, 48, 24);
  const material = new THREE.ShaderMaterial({ name: "sky", uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = (): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.name = "sky";
    m.frustumCulled = false;
    m.renderOrder = -10;
    m.userData.noRays = true;
    return m;
  };
  const mesh = dome();
  let alone: THREE.Scene | null = null;
  return {
    /** Add it to the scene: it stands round whatever looks at it. */
    mesh, uniforms,
    set({ zenith, horizon, ground, gain = 1, sunDir, sunColor, sunSize = 0.03, glow = 1, stars = 0 }: SkyHour): void {
      uniforms.uZenith.value.set(zenith).multiplyScalar(gain); uniforms.uHorizon.value.set(horizon).multiplyScalar(gain); uniforms.uGround.value.set(ground);
      uniforms.uSunDir.value.copy(sunDir).normalize(); uniforms.uSunColor.value.set(sunColor);
      uniforms.uSunSize.value = sunSize; uniforms.uGlow.value = glow; uniforms.uStars.value = stars;
    },
    /** A photographed sky instead of the drawn one (null: the drawn one again). */
    picture(texture: THREE.Texture | null, { turn = 0, gain = 1, sun = 0, tint = "#ffffff", low = 0 }: SkyPicture = {}): void {
      uniforms.uTint.value.set(tint); uniforms.uLow.value = low;
      uniforms.tPicture.value = texture; uniforms.uPicture.value = texture ? 1 : 0;
      uniforms.uTurn.value = turn / (Math.PI * 2); uniforms.uGain.value = gain; uniforms.uSunLeft.value = sun;
    },
    /** The same sky by itself, for baking what things reflect. */
    backdrop(): THREE.Scene {
      if (!alone) { alone = new THREE.Scene(); alone.add(dome()); }
      return alone;
    },
    dispose(): void { geometry.dispose(); material.dispose(); },
  };
}
