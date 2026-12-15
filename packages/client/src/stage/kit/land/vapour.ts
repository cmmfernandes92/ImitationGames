import * as THREE from "three";
import { puffTexture } from "../recipes/puff.ts";
import { range, rng } from "../rng.ts";

/**
 * Vapour: steam off a vent, mist on water, cloud round a peak, snow blown off a ridge. Soft puffs that are born, rise
 * or drift, swell and fade, over and over, each placed on the GPU from the time alone. One draw for all of them.
 */

/** Where a vapour's puffs are born and how they go. Metres and seconds. */
export interface VapourSource {
  readonly at: readonly [number, number, number];
  /** How far from `at` a puff may be born. */
  readonly spread?: readonly [number, number, number];
  /** Metres a second. */
  readonly rise: readonly [number, number, number];
  /** How much each puff's speed differs, 0–1. */
  readonly loose?: number;
  /** Seconds a puff lasts. */
  readonly life: number;
  /** [born, gone]: metres across. */
  readonly size: readonly [number, number];
  readonly opacity: number;
  readonly count: number;
  /** How far the wind carries it, 0–1. */
  readonly bend?: number;
}

/** What a place changes as the light changes: `color`, what the light makes of it; `base`, its colour where it is born (a glow below); `wind`; `fade`, all of it, 0–1. */
export interface VapourLook { color?: THREE.Color; base?: THREE.Color; wind?: readonly [number, number, number]; fade?: number }

/** A vapour from its sources: `{ mesh, uniforms, set, update(dt), dispose }`. */
export function makeVapour({ sources, seed = 1, name = "vapour" }: { sources: readonly VapourSource[]; seed?: number; name?: string }) {
  const r = rng(seed), total = sources.reduce((n, s) => n + s.count, 0);
  const start = new Float32Array(total * 3), vel = new Float32Array(total * 3), life = new Float32Array(total * 4), look = new Float32Array(total * 3);
  let i = 0;
  for (const s of sources) {
    const spread = s.spread ?? [0, 0, 0], loose = s.loose ?? 0.3;
    for (let k = 0; k < s.count; k++, i++) {
      for (let c = 0; c < 3; c++) {
        start[i * 3 + c] = (s.at[c] as number) + range(r, -1, 1) * (spread[c] as number);
        vel[i * 3 + c] = (s.rise[c] as number) * (1 + range(r, -loose, loose)) + range(r, -loose, loose) * 0.12;
      }
      life.set([s.life * range(r, 0.8, 1.2), r(), s.size[0] * range(r, 0.8, 1.25), s.size[1] * range(r, 0.75, 1.3)], i * 4);
      look.set([r(), s.opacity * range(r, 0.7, 1.15), s.bend ?? 1], i * 3);
    }
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  geometry.setAttribute("aStart", new THREE.InstancedBufferAttribute(start, 3));
  geometry.setAttribute("aVel", new THREE.InstancedBufferAttribute(vel, 3));
  geometry.setAttribute("aLife", new THREE.InstancedBufferAttribute(life, 4));
  geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(look, 3));
  geometry.instanceCount = total;

  const map = puffTexture();
  const uniforms = {
    uTime: { value: r() * 50 }, uMap: { value: map }, uFade: { value: 1 },
    uColor: { value: new THREE.Color(1, 1, 1) }, uBase: { value: new THREE.Color(1, 1, 1) }, uWind: { value: new THREE.Vector3() },
  };
  const material = new THREE.ShaderMaterial({
    name, uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aStart; attribute vec3 aVel; attribute vec4 aLife; attribute vec3 aLook;
      uniform float uTime; uniform vec3 uWind;
      varying vec2 vUv; varying float vAlpha; varying float vAge;
      void main() {
        float t = fract(uTime / aLife.x + aLife.y), age = t * aLife.x;
        vec3 p = aStart + aVel * age + uWind * aLook.z * age * (0.35 + 0.65 * t);
        p.xz += vec2(sin(age * 1.3 + aLife.y * 40.0), cos(age * 1.1 + aLife.y * 23.0)) * 0.1 * age;
        float size = mix(aLife.z, aLife.w, sqrt(t));
        float turn = aLook.x * 6.2832 + age * 0.3 * (aLook.x - 0.5);
        vec2 corner = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy * size;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += corner;
        vUv = uv; vAge = t;
        vAlpha = aLook.y * smoothstep(0.0, 0.035, t) * (1.0 - smoothstep(0.4, 1.0, t));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uColor; uniform vec3 uBase; uniform float uFade;
      varying vec2 vUv; varying float vAlpha; varying float vAge;
      void main() {
        float a = texture2D(uMap, vUv).r * vAlpha * uFade;
        if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uBase, uColor, smoothstep(0.0, 0.3, vAge)), a);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.userData.noRays = true;
  return {
    mesh, uniforms,
    set({ color, base, wind, fade }: VapourLook = {}): void {
      if (color) uniforms.uColor.value.copy(color);
      if (base) uniforms.uBase.value.copy(base);
      if (wind) uniforms.uWind.value.fromArray(wind);
      if (fade != null) { uniforms.uFade.value = fade; mesh.visible = fade > 0.004; }
    },
    /** Seconds. */
    update(dt: number): void { uniforms.uTime.value += dt; },
    dispose(): void { geometry.dispose(); quad.dispose(); material.dispose(); map.dispose(); },
  };
}
