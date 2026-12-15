import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { DepthSource } from "./hex-fog/pass.ts";

/* ------------------------------------------------------------------ *
 * The air inside a place, and the finish over the whole picture.
 *
 *  AirPass   — the moonbeam: light through the window is a prism (the
 *              window outline swept along the light), so each sample on
 *              a view ray asks "do I see the window from here?" against
 *              both faces of the wall. Marched at half resolution up to
 *              the scene depth, with dust noise and forward scattering.
 *              Fires and lamps also light the air around them
 *              (analytic in-scatter of a point light, no marching).
 *  GradePass — display-space finish: split tone, vignette, grain.
 *  makeFlames, makeDust — the fire's tongues; motes that only show in the beam.
 * ------------------------------------------------------------------ */

/**
 * GLSL: is point p lit through the window? Everything here is in the window wall's own frame (x along the
 * wall, z into the room): uBeamRot takes a world point there, and is the identity for a window in the −z wall.
 * uL = the direction the light travels.
 */
export const BEAM_GLSL = /* glsl */ `
uniform vec2 uOct[8];
uniform vec3 uL;
uniform vec2 uWallZ;   // inner face, outer face
uniform mat3 uBeamRot;
float octSD(vec2 p) {
  float d = -1e5;
  for (int i = 0; i < 8; i++) {
    vec2 a = uOct[i], b = uOct[(i + 1) % 8];
    vec2 e = normalize(b - a);
    d = max(d, dot(p - a, vec2(e.y, -e.x)));
  }
  return d;
}
float beamAt(vec3 p, float soft) {
  if (p.z < uWallZ.x) return 0.0;
  vec3 qi = p + uL * ((uWallZ.x - p.z) / uL.z);
  vec3 qo = p + uL * ((uWallZ.y - p.z) / uL.z);
  float d = max(octSD(qi.xy), octSD(qo.xy));
  return 1.0 - smoothstep(-soft, soft, d);
}`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const AIR = (glows: number, beam: boolean): string => /* glsl */ `
#define GLOWS ${glows}
#define BEAM ${beam ? 1 : 0}
precision highp sampler3D;
uniform sampler2D tDepth;
uniform sampler3D uNoise;
uniform mat4 uProjInv, uCamWorld;
uniform vec3 uCamPos;
uniform float uNear, uFar, uTime;
uniform vec3 uBeamColor;
uniform float uBeam, uG, uFloor;
uniform vec3 uGlowPos[GLOWS];
uniform vec3 uGlowColor[GLOWS];
uniform float uGlowRadius[GLOWS];
varying vec2 vUv;
${BEAM_GLSL}

float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }

void main() {
  float depth = texture2D(tDepth, vUv).r;
  vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjInv * clip; view /= view.w;
  vec3 wp = (uCamWorld * view).xyz;
  vec3 ro = uCamPos;
  vec3 rd = wp - ro;
  float dist = min(length(rd), 16.0);
  rd = normalize(rd);

  vec3 col = vec3(0.0);
#if BEAM
  // moonbeam
  const int STEPS = 28;
  float dt = dist / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 0.618);
  float acc = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (float(i) + jitter) * dt;
    vec3 q = uBeamRot * p;
    float b = beamAt(q, 0.05);
    if (b <= 0.0) continue;
    float n = texture(uNoise, p * 0.18 + vec3(uTime * 0.006, uTime * 0.002, 0.0)).r;
    n = mix(n, texture(uNoise, p * 0.6 - vec3(0.0, uTime * 0.01, uTime * 0.004)).r, 0.4);
    // thin right at the window, so the view out stays clear
    float dens = (0.35 + 1.3 * smoothstep(0.3, 0.75, n)) * smoothstep(0.0, uFloor, p.y) * smoothstep(0.6, 3.2, q.z - uWallZ.x);
    acc += b * dens * dt;
  }
  col = uBeamColor * uBeam * acc * hg(dot(uBeamRot * rd, -uL), uG);
#endif

  // glows: in-scatter of a point light along the ray, closed form
  for (int i = 0; i < GLOWS; i++) {
    vec3 g = uGlowPos[i] - ro;
    float tc = dot(g, rd);
    float h = max(length(g - rd * tc), 0.06);
    float I = (atan((dist - tc) / h) - atan(-tc / h)) / h;
    col += uGlowColor[i] * I * (1.0 - smoothstep(0.0, uGlowRadius[i], h));   // a halo around the light, not a fog to the horizon
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tDiffuse, tAir;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 a = texture2D(tAir, vUv).rgb * 0.4
         + (texture2D(tAir, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tAir, vUv - vec2(uTexel.x, 0.0)).rgb
          + texture2D(tAir, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tAir, vUv - vec2(0.0, uTexel.y)).rgb) * 0.15;
  vec4 base = texture2D(tDiffuse, vUv);
  gl_FragColor = vec4(base.rgb + a, base.a);
}`;

/** World → a wall's frame, as the beam shader wants it. `frame`: the wall's Matrix4 (its frame → world), or none. */
type Point = readonly [number, number];

function beamFrame(frame: THREE.Matrix4 | null, lightDir: THREE.Vector3): { rot: THREE.Matrix3; dir: THREE.Vector3 } {
  const inv = frame ? frame.clone().invert() : new THREE.Matrix4();
  return { rot: new THREE.Matrix3().setFromMatrix4(inv), dir: lightDir.clone().transformDirection(inv) };
}

/** A light's glow in the air: where it is, its colour and how far the halo reaches. Kept up to date by whoever owns the lights. */
export interface AirGlow {
  readonly pos: THREE.Vector3;
  readonly color: THREE.Color;
  radius: number;
}

export interface AirOptions {
  /** The window the moonbeam comes through, as an outline of 8 points in its wall's plane. None: out of doors, only the glows are drawn. */
  readonly outline?: readonly Point[] | null;
  /** The direction the light travels. */
  readonly lightDir?: THREE.Vector3;
  /** The window wall's inner and outer faces. */
  readonly wallZ?: Point;
  readonly noise?: THREE.Data3DTexture | null;
  /** The window wall's frame, if the window is not in the −z wall. */
  readonly frame?: THREE.Matrix4 | null;
  /** How many lights glow in the air. */
  readonly glows?: number;
  readonly beamColor?: THREE.ColorRepresentation;
  readonly beam?: number;
  readonly g?: number;
  readonly floor?: number;
}

export class AirPass extends Pass {
  readonly glows: AirGlow[];
  private readonly camera: THREE.PerspectiveCamera;
  private readonly depth: DepthSource;
  private readonly air: THREE.WebGLRenderTarget;
  private readonly march: FullScreenQuad;
  private readonly composite: FullScreenQuad;
  private readonly uniforms;
  private readonly compositeUniforms;

  constructor(camera: THREE.PerspectiveCamera, depth: DepthSource, { outline = null, lightDir = new THREE.Vector3(0, -1, 1), wallZ = [0, 0], noise = null, frame = null, glows = 3, beamColor = 0x9fb4e6, beam = 0.06, g = 0.3, floor = 0.15 }: AirOptions = {}) {
    super();
    this.camera = camera;
    this.depth = depth;
    this.air = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const count = Math.max(1, glows);
    this.glows = Array.from({ length: count }, () => ({ pos: new THREE.Vector3(0, -100, 0), color: new THREE.Color(0), radius: 1 }));
    const beamIn = beamFrame(frame, lightDir);
    const none: readonly Point[] = Array.from({ length: 8 }, () => [0, 0] as const);
    this.uniforms = {
      tDepth: { value: null as THREE.Texture | null }, uNoise: { value: noise },
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uNear: { value: camera.near }, uFar: { value: camera.far }, uTime: { value: 0 },
      uBeamColor: { value: new THREE.Color(beamColor) }, uBeam: { value: beam }, uG: { value: g }, uFloor: { value: floor },
      uOct: { value: (outline ?? none).map(([x, y]) => new THREE.Vector2(x, y)) },
      uL: { value: beamIn.dir },
      uWallZ: { value: new THREE.Vector2(...wallZ) },
      uBeamRot: { value: beamIn.rot },
      uGlowPos: { value: this.glows.map((glow) => glow.pos) },
      uGlowColor: { value: this.glows.map((glow) => glow.color) },
      uGlowRadius: { value: this.glows.map((glow) => glow.radius) },
    };
    this.march = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: AIR(count, !!outline), depthTest: false, depthWrite: false }));
    this.compositeUniforms = { tDiffuse: { value: null as THREE.Texture | null }, tAir: { value: this.air.texture }, uTexel: { value: new THREE.Vector2() } };
    this.composite = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.compositeUniforms, vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false }));
  }
  override setSize(w: number, h: number): void {
    this.air.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.compositeUniforms.uTexel.value.set(2 / w, 2 / h);
  }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime?: number): void {
    const u = this.uniforms;
    u.uTime.value += deltaTime ?? 0.016;
    this.glows.forEach((glow, i) => { u.uGlowRadius.value[i] = glow.radius; });
    u.tDepth.value = this.depth.texture;
    u.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(this.camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    renderer.setRenderTarget(this.air);
    this.march.render(renderer);
    this.compositeUniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }
  override dispose(): void { this.air.dispose(); this.march.dispose(); this.composite.dispose(); }
}

const GRADE = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime, uVignette, uGrain;
uniform vec2 uRes;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.94, 0.98, 1.07), vec3(1.0), smoothstep(0.0, 0.3, l));    // cold in the shadows
  c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), smoothstep(0.35, 1.0, l));    // warm in the lights
  vec2 d = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  c *= mix(1.0 - uVignette, 1.0, (1.0 - smoothstep(0.2, 0.95, length(d))));
  c += (hash(vUv * uRes + fract(uTime * 7.31) * 517.0) - 0.5) * uGrain * (1.0 - 0.6 * l);
  gl_FragColor = vec4(c, 1.0);
}`;

export class GradePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly uniforms;

  constructor({ vignette = 0.55, grain = 0.04 }: { vignette?: number; grain?: number } = {}) {
    super();
    this.uniforms = { tDiffuse: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uVignette: { value: vignette }, uGrain: { value: grain }, uRes: { value: new THREE.Vector2(1, 1) } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: GRADE, depthTest: false, depthWrite: false }));
  }
  /** Set the finish for the place now being shown. */
  set({ vignette, grain }: { vignette: number; grain: number }): void {
    this.uniforms.uVignette.value = vignette;
    this.uniforms.uGrain.value = grain;
  }
  override setSize(w: number, h: number): void { this.uniforms.uRes.value.set(w, h); }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime?: number): void {
    this.uniforms.uTime.value += deltaTime ?? 0.016;
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  override dispose(): void { this.quad.dispose(); }
}

const FLAME_FRAG = /* glsl */ `
uniform float uTime, uSeed, uIntensity;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  float t = uTime + uSeed * 17.0;
  vec2 q = vec2(vUv.x - 0.5, vUv.y);
  float n = fbm(vec2(q.x * 4.0 + uSeed, q.y * 3.2 - t * 2.4));
  q.x += (n - 0.5) * 0.35 * q.y;
  float width = 0.4 * pow(max(1.0 - q.y, 0.0), 0.9) * smoothstep(0.0, 0.18, q.y) + 0.015;
  float body = 1.0 - smoothstep(width * 0.35, width, abs(q.x));
  float f = body * (1.0 - smoothstep(0.15, 1.0, q.y + (n - 0.5) * 0.8));
  f = clamp(f * 1.6 - 0.25, 0.0, 1.0);
  vec3 col = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.55, 0.15), smoothstep(0.2, 0.7, f));
  col = mix(col, vec3(1.0, 0.9, 0.7), smoothstep(0.8, 1.0, f));
  gl_FragColor = vec4(col * f * uIntensity, 1.0);
}`;

/** A few camera-facing tongues of flame (additive). */
export type Flames = ReturnType<typeof makeFlames>;

export function makeFlames(count = 4, { width = 0.4, height = 0.6 }: { width?: number; height?: number } = {}) {
  const group = new THREE.Group();
  group.name = 'flames';
  const tongues: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  for (let i = 0; i < count; i++) {
    const s = 0.7 + Math.random() * 0.5;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSeed: { value: Math.random() * 10 }, uIntensity: { value: 2.6 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: FLAME_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const g = new THREE.PlaneGeometry(width * s, height * s);
    g.translate(0, height * s / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.position.set(0, 0, (i - (count - 1) / 2) * 0.16);
    m.userData.noRays = true;
    m.renderOrder = 2;
    group.add(m);
    tongues.push(m);
  }
  const _p = new THREE.Vector3();
  return {
    group,
    update(dt: number, camera: THREE.Camera): void {
      camera.getWorldPosition(_p);
      for (const m of tongues) {
        (m.material.uniforms.uTime as THREE.IUniform<number>).value += dt;
        const w = m.getWorldPosition(new THREE.Vector3());
        m.rotation.y = Math.atan2(_p.x - w.x, _p.z - w.z);   // turn about the vertical toward the camera
      }
    },
  };
}

/** Dust motes that drift through the room and only catch the light inside the beam. */
export function makeDust({ count = 700, box: [min, max], outline, lightDir, wallZ, frame = null, color = 0xc8d4ff, size = 0.012 }: {
  count?: number; box: readonly [readonly [number, number, number], readonly [number, number, number]]; outline: readonly Point[]; lightDir: THREE.Vector3; wallZ: Point;
  frame?: THREE.Matrix4 | null; color?: THREE.ColorRepresentation; size?: number;
}) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = (min[k] as number) + Math.random() * ((max[k] as number) - (min[k] as number));
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const beamIn = beamFrame(frame, lightDir);
  const uniforms = {
    uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSize: { value: size },
    uScale: { value: 800 },
    uOct: { value: outline.map(([x, y]) => new THREE.Vector2(x, y)) },
    uL: { value: beamIn.dir },
    uWallZ: { value: new THREE.Vector2(...wallZ) },
    uBeamRot: { value: beamIn.rot },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime, uSize, uScale;
      varying float vLit;
      ${BEAM_GLSL}
      void main() {
        vec3 p = position;
        float t = uTime * (0.03 + seed * 0.04) + seed * 50.0;
        p += vec3(sin(t * 1.3) * 0.25, sin(t * 0.7 + 2.0) * 0.15 - fract(uTime * 0.004 + seed) * 0.4, cos(t * 1.1) * 0.25);
        vLit = beamAt(uBeamRot * p, 0.04) * (0.4 + 0.6 * sin(uTime * (0.5 + seed) + seed * 30.0) * 0.5 + 0.3);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize * uScale / -mv.z * (0.5 + seed);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vLit;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.0, 0.5, d)) * vLit;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.userData.noRays = true;
  points.renderOrder = 3;
  return { points, uniforms, update(dt: number): void { uniforms.uTime.value += dt; } };
}
