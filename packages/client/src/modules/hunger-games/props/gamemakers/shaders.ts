import * as THREE from "three";
import { hexOutline } from "../../board.ts";
import type { GamemakersGeometries } from "./types.ts";

/**
 * GLSL shaders, holographic light material helpers, and shared hex geometries for Gamemakers' table effects.
 */

/** Shared vertex shader forwarding local, world, and view-space coordinates. */
export const VERT = /* glsl */ `
varying vec3 vView; varying vec3 vWorld; varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

/** Holographic scanline and fresnel-rim fragment shader for muttation projections. */
export const LIGHT = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uShow, uLines;
varying vec3 vView; varying vec3 vWorld;
void main() {
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  float rim = 1.0 - abs(dot(n, normalize(vView)));
  float scan = 0.6 + 0.4 * sin(vWorld.y * uLines - uTime * 7.0);
  float steady = 0.88 + 0.12 * sin(uTime * 41.0) * sin(uTime * 17.3);
  gl_FragColor = vec4(uColor, (0.16 + 0.84 * rim * rim) * scan * steady * uShow);
}`;

/** Rising scanline wall fragment shader for hex cages and rims. */
export const CAGE = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uShow;
varying vec3 vLocal;
void main() {
  float lines = 0.5 + 0.5 * sin(vLocal.y * 60.0 - uTime * 5.0);
  float a = (0.07 + 0.2 * lines * lines) * (1.0 - 0.75 * vLocal.y) * uShow;
  gl_FragColor = vec4(uColor, a);
}`;

/** Drifting tabletop violet fog fragment shader with hex-edge accent. */
export const FOG = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uAmount, uOpacity, uEdge, uApothem;
varying vec3 vLocal; varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vWorld.xz * 26.0 + vec2(uTime * 0.35, uTime * 0.12);
  float drift = 0.55 * noise(p) + 0.3 * noise(p * 2.3 - uTime * 0.2) + 0.15 * noise(p * 5.1);
  vec2 q = abs(vLocal.xz);
  float d = max(q.y, q.x * 0.8660254 + q.y * 0.5) / uApothem;   // 0 in the middle, 1 on the edge
  float a = uOpacity * (0.35 + 0.9 * drift) + uEdge * smoothstep(0.86, 1.0, d);
  gl_FragColor = vec4(uColor * (0.75 + 0.5 * drift), a * uAmount);
}`;

/** Clamped smoothstep easing in `[0, 1]`. */
export const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Creates an additive holographic scanline material owned via `keep`. */
export function makeLightMaterial(
  light: THREE.Color,
  time: { value: number },
  keep: <T extends { dispose(): void }>(x: T) => T,
  lines: number,
): THREE.ShaderMaterial {
  return keep(new THREE.ShaderMaterial({
    name: "gamemakers-light",
    uniforms: { uColor: { value: light.clone() }, uTime: time, uShow: { value: 0 }, uLines: { value: lines } },
    vertexShader: VERT,
    fragmentShader: LIGHT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
}

/** Replaces every mesh's material under `object` with a non-shadowing holographic material. */
export function applyLightMaterial(object: THREE.Object3D, material: THREE.Material): void {
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.material = material;
      o.castShadow = o.receiveShadow = false;
      o.renderOrder = 6;
    }
  });
}

/** Builds shared unit-height hex geometries for fog plates, light cages, cage bars, and outlines. */
export function buildHexGeometries(
  inner: number,
  keep: <T extends { dispose(): void }>(x: T) => T,
): GamemakersGeometries {
  const apothem = (inner * Math.sqrt(3)) / 2;
  const corners = hexOutline([0, 0], inner);
  const tileGeo = (() => {
    const pos: number[] = [];
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corners[i] as [number, number];
      const [bx, bz] = corners[(i + 1) % 6] as [number, number];
      pos.push(0, 0, 0, bx, 0, bz, ax, 0, az);
    }
    return keep(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)));
  })();
  const cageGeo = (() => {
    const pos: number[] = [];
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corners[i] as [number, number];
      const [bx, bz] = corners[(i + 1) % 6] as [number, number];
      pos.push(ax, 0, az, bx, 0, bz, bx, 1, bz, ax, 0, az, bx, 1, bz, ax, 1, az);
    }
    return keep(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)));
  })();
  const barsGeo = (() => {
    const pos: number[] = [];
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corners[i] as [number, number];
      const [bx, bz] = corners[(i + 1) % 6] as [number, number];
      pos.push(ax, 0, az, ax, 1, az);
      for (const y of [0, 0.5, 1]) pos.push(ax, y, az, bx, y, bz);
    }
    return keep(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)));
  })();
  const outlineGeo = keep(new THREE.BufferGeometry().setFromPoints(hexOutline([0, 0], inner * 0.97).map(([x, z]) => new THREE.Vector3(x, 0, z))));
  return { apothem, tileGeo, cageGeo, barsGeo, outlineGeo };
}
