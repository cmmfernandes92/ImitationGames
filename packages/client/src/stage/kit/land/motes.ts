import * as THREE from "three";
import { range, rng } from "../rng.ts";

/**
 * Motes: small lights adrift in the air, each wandering about its own spot and coming and going (fireflies; with
 * `blink` 0, dust in a sunbeam). Placed on the GPU from the time alone; one draw for all of them.
 */

/** Where the motes are and how they move. */
export interface MotesOptions {
  /** Each mote's home, [x, y, z]. */
  readonly spots: readonly (readonly [number, number, number])[];
  /** Metres it wanders from home, per axis. */
  readonly wander?: readonly [number, number, number];
  /** Metres. */
  readonly size?: number;
  readonly color?: THREE.ColorRepresentation;
  /** 0–1: 0 steady, 1 each comes and goes. */
  readonly blink?: number;
  readonly pace?: number;
  readonly seed?: number;
  readonly name?: string;
}

/** How the motes look now: `glow` scales their light (near 0 hides them). */
export interface MotesLook { glow?: number; color?: THREE.ColorRepresentation }

/** Motes over `spots`: `{ mesh, set, update(dt), dispose }`. */
export function makeMotes({ spots, wander = [0.6, 0.3, 0.6], size = 0.035, color = "#d8ff7a", blink = 1, pace = 1, seed = 1, name = "motes" }: MotesOptions) {
  const r = rng(seed), n = spots.length;
  const home = new Float32Array(n * 3), phase = new Float32Array(n * 4);
  spots.forEach((s, i) => { home.set(s, i * 3); phase.set([r() * 6.28, r() * 6.28, r() * 6.28, range(r, 0.6, 1.4)], i * 4); });
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  geometry.setAttribute("aHome", new THREE.InstancedBufferAttribute(home, 3));
  geometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 4));
  geometry.instanceCount = n;
  const uniforms = {
    uTime: { value: 0 }, uGlow: { value: 1 }, uColor: { value: new THREE.Color(color) },
    uWander: { value: new THREE.Vector3(...wander) }, uShape: { value: new THREE.Vector3(size, blink, pace) },
  };
  const material = new THREE.ShaderMaterial({
    name, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aHome; attribute vec4 aPhase;
      uniform float uTime; uniform vec3 uWander; uniform vec3 uShape;
      varying vec2 vUv; varying float vLit;
      void main() {
        float t = uTime * uShape.z * aPhase.w;
        vec3 p = aHome + uWander * vec3(sin(t * 0.31 + aPhase.x) + 0.5 * sin(t * 0.83 + aPhase.y), sin(t * 0.47 + aPhase.z), cos(t * 0.29 + aPhase.y) + 0.5 * sin(t * 0.71 + aPhase.x));
        float on = max(0.0, sin(t * 1.3 + aPhase.x * 3.0));
        on *= on; on *= on;
        vLit = mix(1.0, on, uShape.y);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * uShape.x * (0.6 + 0.4 * vLit) * 6.0;
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uGlow;
      varying vec2 vUv; varying float vLit;
      void main() {
        vec2 d = (vUv - 0.5) * 2.0;
        float r2 = dot(d, d);
        float a = (exp(-r2 * 40.0) * 3.0 + exp(-r2 * 5.0) * 0.22) * (1.0 - smoothstep(0.7, 1.0, r2));
        gl_FragColor = vec4(uColor * a * vLit * uGlow, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.noRays = true;
  return {
    mesh,
    set({ glow, color: c }: MotesLook = {}): void {
      if (c) uniforms.uColor.value.set(c);
      if (glow != null) { uniforms.uGlow.value = glow; mesh.visible = glow > 0.01; }
    },
    /** Seconds. */
    update(dt: number): void { uniforms.uTime.value += dt; },
    dispose(): void { geometry.dispose(); quad.dispose(); material.dispose(); },
  };
}
