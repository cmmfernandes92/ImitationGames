import * as THREE from "three";
import { hammered } from "../../../stage/kit/textures.ts";

/* ------------------------------------------------------------------ *
 * The seer's crystal ball: an instrument, not a character.
 *
 *  ball   — clear quartz sphere. One shader: a fresnel mirror of the
 *           room (window, fire, lantern) on the outside, and a short raymarch
 *           through a lavender smoke that swirls inside. `glow` (0..1)
 *           wakes it: the smoke brightens and turns faster.
 *  cradle — four flared, hammered-iron prongs and four small ones
 *           between them, on a squat hub.
 *  light  — a violet point light at the heart of the ball, following glow.
 *
 * The room the ball reflects is described, not rendered: points for
 * the window, the fire and the lantern (world space).
 * ------------------------------------------------------------------ */

const BALL_VERT = /* glsl */ `
varying vec3 vObj, vWorld, vN;
void main() {
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BALL_FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uGlow, uFire;
uniform vec3 uFlow;    // x: swirl phase, y: rise — integrated on the CPU, so a change of pace never jumps
uniform vec3 uStar;    // a faint light wandering slowly through the smoke
uniform vec3 uWinPos, uWinColor, uFirePos, uFireColor, uLampPos, uLampColor;
uniform vec3 uDeep, uMist, uCore;
uniform mat4 uModel;   // the ball's world matrix (modelMatrix is vertex-only)
varying vec3 vObj, vWorld, vN;

// the room, as the ball sees it from its centre: dark, a cold window, a warm fire, the lantern.
// Lights are bright enough that even glass's 4% reflection makes a crisp highlight.
vec3 room(vec3 d, vec3 from, float panel) {
  vec3 c = mix(vec3(0.012, 0.009, 0.008), vec3(0.03, 0.026, 0.024), smoothstep(-0.4, 0.6, d.y));
  vec3 w = normalize(uWinPos - from);
  c += uWinColor * 3.0 * panel * smoothstep(0.962, 0.972, dot(d, w));    // the window: a crisp panel
  c += uWinColor * 40.0 * smoothstep(0.9995, 0.9999, dot(d, normalize(w + vec3(0.06, 0.09, 0.0))));   // the moon in it
  c += uFireColor * uFire * 4.0 * smoothstep(0.985, 0.993, dot(d, normalize(uFirePos - from)));
  c += uLampColor * 60.0 * smoothstep(0.9992, 0.9998, dot(d, normalize(uLampPos - from)));
  return c;
}

vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }

// two veils turning slowly against each other, twisted with height, rising very slowly
float smoke(vec3 p) {
  vec3 q1 = turn(p, uFlow.x + p.y * 1.2);
  vec3 q2 = turn(p, -uFlow.x * 0.6 - p.y * 0.8);
  float n = texture(uNoise, q1 * 0.38 + vec3(0.0, uFlow.y, 0.0)).r * 0.7
          + texture(uNoise, q2 * 0.9 - vec3(0.0, uFlow.y * 1.6, 0.0)).r * 0.3;
  float shell = smoothstep(0.25, 0.97, length(p));               // mottled near the glass, clearer at the heart
  return smoothstep(0.5, 0.85, n) * (0.2 + 0.8 * shell);          // sparse veils: dark depth shows between them
}

void main() {
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 N = normalize(vN);
  vec3 C = (uModel * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float cosi = clamp(dot(-V, N), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);

  // into the glass
  mat3 toObj = inverse(mat3(uModel));
  vec3 rd = normalize(toObj * refract(V, N, 1.0 / 1.46));
  vec3 ro = vObj;
  float tExit = max(-2.0 * dot(ro, rd), 0.0);
  const int STEPS = 14;
  float dt = tExit / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 acc = vec3(0.0);
  float T = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (float(i) + jitter) * dt;
    float d = smoke(p);
    float core = exp(-dot(p, p) * 2.5);
    float low = (1.0 - smoothstep(-0.95, -0.2, p.y));                    // light gathered where the cradle holds it
    // awake, the smoke draws itself into bright threads along its folds
    float thread = smoothstep(0.4, 1.0, 1.0 - abs(d - 0.5) * 2.0) * smoothstep(0.3, 0.9, uGlow);
    float star = exp(-dot(p - uStar, p - uStar) * 14.0);           // the wandering light, lighting the smoke near it
    vec3 col = mix(uDeep, uMist, d) * (0.18 + 0.35 * uGlow + 1.2 * uGlow * core) + uCore * (core * uGlow * 0.9 + low * 0.35 + thread * 1.0 + star * (0.6 + 1.6 * uGlow));
    float a = d * dt * 1.5;
    acc += T * col * a;
    T *= exp(-a * 0.7);
  }
  // out the far side: the room seen through the ball is upside down and dim
  vec3 pe = ro + rd * tExit;
  vec3 outW = refract(normalize(mat3(uModel) * rd), -normalize(mat3(uModel) * pe), 1.46);
  if (dot(outW, outW) < 1e-4) outW = reflect(normalize(mat3(uModel) * rd), -normalize(mat3(uModel) * pe));
  vec3 inside = acc + T * min(room(normalize(outW), C, 0.25), vec3(2.0)) * 0.16 * vec3(0.9, 0.85, 1.0);

  vec3 R = reflect(V, N);
  float edge = pow(1.0 - cosi, 2.0);
  vec3 col = mix(inside * (1.0 - 0.6 * edge), room(R, C, 1.0), F);   // the glass thickens and darkens toward its rim
  col += uMist * pow(1.0 - cosi, 4.0) * (0.03 + 0.1 * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

type Pair = readonly [number, number];

/** One prong: a side silhouette (r outward, y up) extruded to a thick, chamfered blade. */
function prong(points: readonly Pair[], thickness: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -thickness / 2);
  return g;
}

// silhouettes in ball radii; the ball's centre sits at y = 1.5
// the tall prongs end just past the ball's equator (y 1.5): they cup the lower half, they don't cage it
const BIG: readonly Pair[] = [[0.3, 0], [1.3, 0], [1.22, 0.12], [0.92, 0.38], [0.96, 0.82], [1.17, 1.2], [1.24, 1.4], [1.2, 1.64], [1.07, 1.38], [0.99, 1.16], [0.85, 0.96], [0.62, 0.78], [0.3, 0.66]];
const SMALL: readonly Pair[] = [[0.3, 0], [0.95, 0], [0.8, 0.3], [0.78, 0.7], [0.93, 1.12], [0.72, 0.86], [0.55, 0.7], [0.3, 0.6]];

export interface CrystalBallOptions {
  readonly radius?: number;
  /** A tiling 3D noise texture (the fog's will do). */
  readonly noise: THREE.Data3DTexture;
  /** What it reflects, in world space. */
  readonly winPos: THREE.Vector3;
  readonly firePos: THREE.Vector3;
  readonly lampPos: THREE.Vector3;
}

export type CrystalBall = ReturnType<typeof makeCrystalBall>;

export function makeCrystalBall({ radius = 0.13, noise, winPos, firePos, lampPos }: CrystalBallOptions) {
  const group = new THREE.Group();
  group.name = "crystal-ball";

  const uniforms = {
    uNoise: { value: noise },
    uFlow: { value: new THREE.Vector3() },
    uStar: { value: new THREE.Vector3() },
    uGlow: { value: 0.35 },
    uFire: { value: 1 },
    uWinPos: { value: winPos.clone() },
    uWinColor: { value: new THREE.Color(0.55, 0.65, 0.9) },
    uFirePos: { value: firePos.clone() },
    uFireColor: { value: new THREE.Color(2.4, 0.9, 0.3) },
    uLampPos: { value: lampPos.clone() },
    uLampColor: { value: new THREE.Color(1.0, 0.62, 0.3) },
    uDeep: { value: new THREE.Color(0x1a0a2c) },
    uMist: { value: new THREE.Color(0xc7aef0) },
    uCore: { value: new THREE.Color(0xe8d8ff) },
    uModel: { value: new THREE.Matrix4() },
  };
  const glass = new THREE.ShaderMaterial({ uniforms, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), glass);
  ball.name = "ball";
  uniforms.uModel.value = ball.matrixWorld;
  ball.scale.setScalar(radius);
  ball.position.y = radius * 1.5;
  group.add(ball);

  // ---- cradle ----
  const bump = hammered();
  bump.repeat.set(3, 3);
  const iron = new THREE.MeshStandardMaterial({ color: 0x6a6058, metalness: 0.75, roughness: 0.5, bumpMap: bump, bumpScale: 1.5, flatShading: true, name: "cradle-iron" });
  const big = prong(BIG, 0.2), small = prong(SMALL, 0.16);
  const hubGeo = new THREE.CylinderGeometry(0.42, 0.55, 0.52, 8), cupGeo = new THREE.CylinderGeometry(0.42, 0.3, 0.12, 8);
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(i % 2 ? small : big, iron);
    m.rotation.y = (i / 8) * Math.PI * 2 + Math.PI / 4;
    m.scale.setScalar(radius);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  const hub = new THREE.Mesh(hubGeo, iron);
  hub.position.y = 0.26 * radius;
  hub.scale.setScalar(radius);
  const cup = new THREE.Mesh(cupGeo, iron);
  cup.position.y = 0.58 * radius;
  cup.scale.setScalar(radius);
  for (const m of [hub, cup]) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  const light = new THREE.PointLight(0xa47cff, 0, 0, 2);
  light.position.y = radius * 1.5;
  group.add(light);

  let glow = uniforms.uGlow.value, target = glow, t = 0;
  const BASE = 0.35; // light at glow 1, candela
  return {
    group, ball, light, uniforms, radius,
    center: ball.position,
    get glow() {
      return target;
    },
    set glow(v: number) {
      target = v;
    },
    update(dt: number): void {
      glow += (target - glow) * (1 - Math.exp(-dt * 0.8)); // wakes over a few seconds, not at once
      t += dt;
      const f = uniforms.uFlow.value;
      f.x += dt * (0.035 + 0.05 * glow); // swirl: a slow turn, a little quicker awake
      f.y += dt * (0.004 + 0.005 * glow); // rise
      // a long, even breath
      const breathe = 1 + Math.sin(t * 0.7) * 0.06 * (0.4 + glow);
      // the light inside drifts on a slow, never-quite-repeating path
      uniforms.uStar.value.set(Math.sin(t * 0.11) * 0.4, Math.sin(t * 0.073 + 1.3) * 0.3, Math.cos(t * 0.09) * 0.4);
      uniforms.uGlow.value = glow * breathe;
      light.intensity = BASE * (0.25 + glow * 2.2) * breathe;
    },
    dispose(): void {
      for (const g of [ball.geometry, big, small, hubGeo, cupGeo]) g.dispose();
      bump.dispose();
      glass.dispose();
      iron.dispose();
    },
  };
}
