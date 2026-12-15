import * as THREE from "three";
import { range, rng } from "../rng.ts";

/** One fish's oval swimming path under still water. Lengths in metres, pace in radians/s. */
export interface FishSpec {
  /** Path centre `[x, depthY, z]`, metres. */
  readonly at: readonly [number, number, number];
  /** Oval radii `[rx, rz]`, metres. */
  readonly radius: readonly [number, number];
  /** Angular speed in radians/s (negative reverses direction). */
  readonly pace?: number;
  /** Fish length, metres. */
  readonly size?: number;
  /** Linear RGB multiplier. */
  readonly tint?: readonly [number, number, number];
}

/** Options for `makeShoal`. */
export interface ShoalOptions {
  readonly fish: readonly FishSpec[];
  readonly seed?: number;
  readonly name?: string;
}

/** Lighting update for a shoal (`light`: hour colour multiplier). */
export interface ShoalLook {
  readonly light?: THREE.Color;
}

/** Instanced underwater shoal driven on the GPU by time alone. */
export interface Shoal {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  set(look?: ShoalLook): void;
  /** Advances the swim clock by `dt` seconds. */
  update(dt: number): void;
  dispose(): void;
}

function fishGeometry(): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], color: number[] = [], along: number[] = [], index: number[] = [];
  const RINGS: readonly (readonly [number, number])[] = [[-0.5, 0.0], [-0.4, 0.5], [-0.22, 0.92], [0.0, 1.0], [0.2, 0.72], [0.36, 0.32], [0.44, 0.14]];
  const SIDES = 6, H = 0.14, Wd = 0.085;
  RINGS.forEach(([x, k], i) => {
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * 6.2832, cy = Math.cos(a), cz = Math.sin(a);
      position.push(x, cy * H * k, cz * Wd * k); normal.push(0, cy, cz);
      const back = 0.5 + 0.5 * cy;
      color.push(0.75 + 0.25 * back, 0.42 + 0.3 * (1 - back), 0.3 * (1 - back) + 0.05);
      along.push((x + 0.5) * 0.9);
    }
    if (i > 0) for (let j = 0; j < SIDES; j++) { const p = (i - 1) * SIDES + j, q = (i - 1) * SIDES + ((j + 1) % SIDES); index.push(p, p + SIDES, q, q, p + SIDES, q + SIDES); }
  });
  const fin = (pts: readonly (readonly [number, number])[], a: (x: number) => number): void => {
    const base = position.length / 3;
    for (const [x, y] of pts) { position.push(x, y, 0); normal.push(0, 0.4, 1); color.push(1.0, 0.55, 0.2); along.push(a(x)); }
    index.push(base, base + 1, base + 2);
    if (pts.length === 4) index.push(base, base + 2, base + 3);
  };
  fin([[0.42, 0], [0.62, 0.15], [0.56, 0], [0.62, -0.15]], (x) => 0.85 + (x - 0.42) * 0.8);
  fin([[-0.1, 0.13], [0.06, 0.22], [0.2, 0.1]], (x) => (x + 0.5) * 0.9);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(index);
  return g;
}

/** Instanced shoal of small fish swimming slow GPU-animated ovals under clear water. */
export function makeShoal({ fish, seed = 1, name = "fish" }: ShoalOptions): Shoal {
  const r = rng(seed * 331 + 7), n = fish.length, one = fishGeometry();
  const loop = new Float32Array(n * 4), swim = new Float32Array(n * 4), tint = new Float32Array(n * 3);
  fish.forEach((f, i) => {
    loop.set([f.at[0], f.at[2], f.radius[0], f.radius[1]], i * 4);
    swim.set([r() * 6.28, f.pace ?? range(r, 0.12, 0.25) * (r() < 0.5 ? -1 : 1), f.size ?? range(r, 0.2, 0.3), f.at[1]], i * 4);
    tint.set(f.tint ?? [1, range(r, 0.75, 1), range(r, 0.6, 1)], i * 3);
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = one.index;
  for (const attr of ["position", "normal", "color", "aAlong"] as const) geometry.setAttribute(attr, one.getAttribute(attr));
  geometry.setAttribute("aLoop", new THREE.InstancedBufferAttribute(loop, 4));
  geometry.setAttribute("aSwim", new THREE.InstancedBufferAttribute(swim, 4));
  geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  geometry.instanceCount = n;
  const uniforms = { uTime: { value: r() * 100 }, uLight: { value: new THREE.Color(1, 1, 1) } };
  const material = new THREE.ShaderMaterial({
    name, uniforms, vertexColors: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aLoop; attribute vec4 aSwim; attribute vec3 aTint; attribute float aAlong;
      uniform float uTime;
      varying vec3 vColor2; varying float vUp;
      void main() {
        float a = aSwim.x + uTime * aSwim.y, way = sign(aSwim.y);
        // an oval pulled a little out of true, so that no two rounds are the same; it rises and sinks a little on the way
        float wob = 1.0 + 0.2 * sin(a * 3.0 + aSwim.x * 5.0);
        vec2 mid = aLoop.xy + vec2(cos(a) * aLoop.z, sin(a) * aLoop.w) * wob;
        vec2 d = normalize(vec2(-sin(a) * aLoop.z, cos(a) * aLoop.w)) * way;                  // the way it is heading
        float beat = sin(uTime * (5.0 + 14.0 * abs(aSwim.y)) + aSwim.x * 9.0 - aAlong * 4.0);
        vec3 p = position;
        p.z += beat * 0.16 * aAlong * aAlong;                                                  // its tail goes
        p *= aSwim.z;
        vec3 w = vec3(mid.x, aSwim.w + 0.025 * sin(a * 2.0 + aSwim.x * 3.0), mid.y) - vec3(d.x, 0.0, d.y) * p.x + vec3(0.0, p.y, 0.0) + vec3(-d.y, 0.0, d.x) * p.z;
        vColor2 = color * aTint; vUp = normal.y;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      varying vec3 vColor2; varying float vUp;
      void main() {
        gl_FragColor = vec4(vColor2 * vColor2 * uLight * (0.55 + 0.45 * vUp), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.userData.noRays = true;
  return {
    mesh,
    set({ light }: ShoalLook = {}) { if (light) uniforms.uLight.value.copy(light); },
    update(dt: number) { uniforms.uTime.value += dt; },
    dispose() { geometry.dispose(); one.dispose(); material.dispose(); },
  };
}
