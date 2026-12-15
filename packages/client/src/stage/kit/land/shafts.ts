import * as THREE from "three";
import { range, rng } from "../rng.ts";

/**
 * Shafts: light coming down through leaves, seen in the air. Each is a long soft blade standing on a spot of ground,
 * leaning the way the sun is and turned about its length to face the eye. One draw for all; added to the picture.
 */

/** Where the shafts stand and how big they are. */
export interface ShaftsOptions {
  /** Where each stands, [x, y, z]. */
  readonly spots: readonly (readonly [number, number, number])[];
  /** Metres. */
  readonly length?: number;
  /** [least, most], metres. */
  readonly width?: readonly [number, number];
  readonly seed?: number;
  readonly name?: string;
}

/** How the shafts look now: `toSun` the way to the sun; `strength` 0 hides them. */
export interface ShaftsLook { toSun?: THREE.Vector3; color?: THREE.Color; strength?: number }

/** Shafts of light over `spots`: `{ mesh, set, update(dt), dispose }`. */
export function makeShafts({ spots, length = 14, width = [0.5, 1.3], seed = 1, name = "shafts" }: ShaftsOptions) {
  const r = rng(seed), n = spots.length;
  const foot = new Float32Array(n * 3), shape = new Float32Array(n * 3);
  spots.forEach((s, i) => { foot.set(s, i * 3); shape.set([range(r, width[0], width[1]), length * range(r, 0.7, 1.1), r()], i * 3); });
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  geometry.setAttribute("aFoot", new THREE.InstancedBufferAttribute(foot, 3));
  geometry.setAttribute("aShape", new THREE.InstancedBufferAttribute(shape, 3));
  geometry.instanceCount = n;
  const uniforms = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uColor: { value: new THREE.Color(1, 1, 1) }, uStrength: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    name, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aFoot; attribute vec3 aShape;
      uniform vec3 uSun;
      varying vec2 vUv; varying float vSeed;
      void main() {
        vec3 base = (modelMatrix * vec4(aFoot, 1.0)).xyz;
        vec3 side = normalize(cross(uSun, cameraPosition - base) + vec3(1e-5));
        vec3 p = base + uSun * (uv.y * aShape.y) + side * (uv.x - 0.5) * aShape.x * (0.55 + 0.9 * uv.y);
        vUv = uv; vSeed = aShape.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uStrength; uniform vec3 uColor;
      varying vec2 vUv; varying float vSeed;
      void main() {
        float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float along = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.3, 1.0, vUv.y));
        float breath = 0.7 + 0.3 * sin(uTime * 0.5 + vSeed * 40.0);
        gl_FragColor = vec4(uColor * across * across * along * breath * uStrength, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.noRays = true;
  return {
    mesh,
    set({ toSun, color, strength }: ShaftsLook = {}): void {
      if (toSun) uniforms.uSun.value.copy(toSun);
      if (color) uniforms.uColor.value.copy(color);
      if (strength != null) { uniforms.uStrength.value = strength; mesh.visible = strength > 0.004; }
    },
    /** Seconds. */
    update(dt: number): void { uniforms.uTime.value += dt; },
    dispose(): void { geometry.dispose(); quad.dispose(); material.dispose(); },
  };
}
