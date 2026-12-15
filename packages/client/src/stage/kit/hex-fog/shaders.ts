import type * as THREE from "three";

type Uniform<T> = { value: T };

/** Uniforms shared between the hex-fog state and its raymarch pass. */
export type HexFogUniforms = {
  readonly tDepth: Uniform<THREE.Texture | null>;
  readonly tLow: Uniform<THREE.Texture | null>;
  /** Picture pixels across one fog pixel (integer 1–4). */
  readonly uK: Uniform<number>;
  /** 16×16 RGBA float texture: r age (nights), g fill (0–1), b surge (0–1), indexed by (q + 8, r + 8). */
  readonly uCells: Uniform<THREE.DataTexture>;
  readonly uNoise: Uniform<THREE.Data3DTexture>;
  readonly uProjInv: Uniform<THREE.Matrix4>;
  readonly uCamWorld: Uniform<THREE.Matrix4>;
  readonly uCamPos: Uniform<THREE.Vector3>;
  /** Smoothed ground height map in metres (R channel) over `[-uReach, uReach]`. */
  readonly uGround: Uniform<THREE.DataTexture>;
  readonly uReach: Uniform<number>;
  readonly uGroundTop: Uniform<number>;
  /** Elapsed time, seconds. */
  readonly uTime: Uniform<number>;
  /** Hex circumradius, metres. */
  readonly uSize: Uniform<number>;
  /** Outer bounding radius, metres. */
  readonly uRadius: Uniform<number>;
  readonly uFloor: Uniform<number>;
  readonly uTop: Uniform<number>;
  readonly uStep: Uniform<number>;
  readonly uThick: Uniform<THREE.Color>;
  readonly uDeep: Uniform<THREE.Color>;
  readonly uThin: Uniform<THREE.Color>;
  readonly uThinMix: Uniform<number>;
  readonly uAmbient: Uniform<THREE.Color>;
  readonly uSun: Uniform<THREE.Color>;
  readonly uSunDir: Uniform<THREE.Vector3>;
  readonly uWind: Uniform<THREE.Vector3>;
  readonly uHeights: Uniform<THREE.Vector3>;
  readonly uDense: Uniform<THREE.Vector3>;
  readonly uBreak: Uniform<THREE.Vector2>;
  readonly uGlow: Uniform<number>;
  readonly uLine: Uniform<number>;
  readonly uRamp: Uniform<number>;
  readonly uBlend: Uniform<number>;
  readonly uLean: Uniform<number>;
};

/** Full-screen quad vertex shader. */
export const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Raymarched hex-cell fog fragment shader, evaluated at reduced resolution against LOW's depth. */
export const MARCH = /* glsl */ `
precision highp float;
precision highp sampler3D;
uniform sampler2D tDepth;     // the scene's depth (only its size is read here)
uniform sampler2D tLow;       // this fog pixel's depth, chosen from its block of the picture (LOW)
uniform int uK;               // how many picture pixels a fog pixel is across
uniform sampler2D uGround;   // the ground's height, metres, over a square 2 * uReach across
uniform float uReach, uGroundTop;
uniform sampler2D uCells;     // r: nights closed, g: how far in the fog has come (0–1), b: a surge (0–1), by hex (q + 8, r + 8)
uniform sampler3D uNoise;
uniform mat4 uProjInv, uCamWorld;
uniform vec3 uCamPos;
uniform float uTime, uSize, uRadius, uFloor, uTop, uStep;
uniform vec3 uThick, uDeep, uThin, uAmbient, uSun, uSunDir, uWind;
uniform vec3 uHeights, uDense;
uniform vec2 uBreak;
uniform float uThinMix, uGlow, uLine, uRamp, uBlend, uLean;

const vec2 N0 = vec2(0.0, -1.0), N1 = vec2(0.8660254, -0.5), N2 = vec2(0.8660254, 0.5);

vec3 cellData(ivec2 c) {
  ivec2 t = c + 8;
  if (t.x < 0 || t.y < 0 || t.x > 15 || t.y > 15) return vec3(0.0);
  return texelFetch(uCells, t, 0).rgb;
}
ivec2 step6(int k) {
  if (k == 0) return ivec2(0, -1);
  if (k == 1) return ivec2(1, -1);
  if (k == 2) return ivec2(1, 0);
  if (k == 3) return ivec2(0, 1);
  if (k == 4) return ivec2(-1, 1);
  return ivec2(-1, 0);
}
float byAge(vec3 v, float a) {
  return a < 1.0 ? v.x * a : a < 2.0 ? mix(v.x, v.y, a - 1.0) : mix(v.y, v.z, min(a - 2.0, 1.0));
}
float tall(float a) { return a < 1.0 ? uHeights.x * sqrt(max(a, 0.0)) : byAge(uHeights, a); }

float groundAt(vec2 p) { return texture2D(uGround, p / (2.0 * uReach) + 0.5).r; }

void main() {
  // its depth as LOW chose it, and its ray through the middle of the block of the picture it stands for
  ivec2 px = ivec2(gl_FragCoord.xy);
  float depth = texelFetch(tLow, min(px, textureSize(tLow, 0) - 1), 0).r;
  vec2 uv = (vec2(px * uK) + 0.5 * float(uK)) / vec2(textureSize(tDepth, 0));
  vec4 view = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  view /= view.w;
  vec3 ro = uCamPos, rd = (uCamWorld * view).xyz - ro;
  float t1 = depth >= 1.0 ? 1e5 : length(rd), t0 = 0.0;
  rd = normalize(rd);
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);   // (rgb: its light; a: how much of the scene shows through)

  // where the ray is under the highest fog, and inside the dome
  if (abs(rd.y) > 1e-5) {
    float a = (uFloor - ro.y) / rd.y, b = (uTop - ro.y) / rd.y;
    t0 = max(t0, min(a, b)); t1 = min(t1, max(a, b));
  } else if (ro.y < uFloor || ro.y > uTop) return;
  float B = dot(ro, rd), D = B * B - dot(ro, ro) + uRadius * uRadius;
  if (D <= 0.0) return;
  D = sqrt(D);
  t0 = max(t0, -B - D); t1 = min(t1, -B + D);
  if (t1 <= t0) return;

  float h = uSize * 0.8660254;
  vec3 p = ro + rd * (t0 + 1e-3);
  vec3 f = vec3(p.x / 1.5, -p.x / 3.0 + 0.57735027 * p.z, 0.0) / uSize;
  f.z = -f.x - f.y;
  vec3 g = floor(f + 0.5), d = abs(g - f);
  if (d.x > d.y && d.x > d.z) g.x = -g.y - g.z; else if (d.y > d.z) g.y = -g.x - g.z;
  ivec2 cell = ivec2(g.xy);

  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 wind = uWind * uTime;
  vec3 lit = vec3(0.0);
  float T = 1.0, t = t0, before = -1.0;
  float toSun = max(dot(rd, uSunDir), 0.0), sunward = 0.55 + 0.9 * toSun * toSun * toSun * toSun;

  for (int i = 0; i < 20; i++) {
    vec2 c = vec2(1.5 * float(cell.x), 1.7320508 * (float(cell.y) + 0.5 * float(cell.x))) * uSize;
    vec2 pl = ro.xz + rd.xz * t - c;
    // where the ray leaves this hex, and across which edge
    float tx = 1e9; int out6 = 0;
    float dn = dot(rd.xz, N0);
    if (abs(dn) > 1e-6) { float tt = (sign(dn) * h - dot(pl, N0)) / dn; if (tt < tx) { tx = tt; out6 = dn > 0.0 ? 0 : 3; } }
    dn = dot(rd.xz, N1);
    if (abs(dn) > 1e-6) { float tt = (sign(dn) * h - dot(pl, N1)) / dn; if (tt < tx) { tx = tt; out6 = dn > 0.0 ? 1 : 4; } }
    dn = dot(rd.xz, N2);
    if (abs(dn) > 1e-6) { float tt = (sign(dn) * h - dot(pl, N2)) / dn; if (tt < tx) { tx = tt; out6 = dn > 0.0 ? 2 : 5; } }
    float tEnd = min(t + max(tx, 0.0), t1);

    vec3 me = cellData(cell);
    float here = min(me.x, 1.0) * me.y;
    // the foot of the glass: light where the ray crosses from fog to none (or back), low down
    if (before >= 0.0) {
      vec3 foot = ro + rd * t;
      float y = foot.y - groundAt(foot.xz);
      lit += T * uThick * uLine * (uAmbient + uSun + 0.25) * abs(here - before) * exp(-abs(y) / 0.16);
    }
    before = here;

    if (me.x > 0.0 && me.y > 0.0) {
      vec3 nb[6];
      float oldest = me.x;
      for (int k = 0; k < 6; k++) { nb[k] = cellData(cell + step6(k)); oldest = max(oldest, nb[k].x); }
      float top = tall(oldest + uRamp) * 2.25 + uGroundTop;
      float a = t, b = tEnd;
      if (abs(rd.y) > 1e-5) {
        float u = (uFloor - ro.y) / rd.y, v = (top - ro.y) / rd.y;
        a = max(a, min(u, v)); b = min(b, max(u, v));
      }
      if (b > a) {
        float n = clamp(ceil((b - a) / uStep), 2.0, 10.0), dt = (b - a) / n;
        float rc = length(c), ring = (abs(float(cell.x)) + abs(float(cell.y)) + abs(float(cell.x + cell.y))) * 0.5;
        float jit = fract(ign + float(i) * 0.618);
        for (int s = 0; s < 10; s++) {
          if (float(s) >= n) break;
          vec3 q = ro + rd * (a + (float(s) + jit) * dt);
          vec2 l = q.xz - c;
          float e0 = dot(l, N0), e1 = dot(l, N1), e2 = dot(l, N2), r = length(q.xz);
          float dist[6];
          dist[0] = h - e0; dist[1] = h - e1; dist[2] = h - e2; dist[3] = h + e0; dist[4] = h + e1; dist[5] = h + e2;
          float age = me.x, glass = exp(-max(uRadius - length(q), 0.0) / uLean);
          for (int k = 0; k < 6; k++) {
            float on = nb[k].x > 0.0 ? nb[k].y : 0.0;
            age += 0.5 * (nb[k].x - me.x) * (1.0 - smoothstep(0.0, uBlend, dist[k])) * on;
            glass += (1.0 - on) * exp(-max(dist[k], 0.0) / uLean);
          }
          age = max(age + uRamp * (r - rc) / (uSize * 1.7320508), 0.15 * me.x);
          glass = min(glass, 1.4);

          float roll = texture(uNoise, vec3(q.x, 0.0, q.z) * 0.011 + vec3(wind.x, uTime * 0.004, wind.z) * 0.011).r;
          // how far in it has come: on the plate it gathers out of nothing, on the board it comes in from the dome's side
          float m = 1.0;
          if (me.y < 1.0) {
            if (ring > 3.5) { float th = 1.0 - me.y; m = smoothstep(th - 0.3, th + 0.3, roll * 0.5 + 0.25) * smoothstep(0.0, 0.15, me.y); }
            else { float rf = mix(rc + uSize + 5.0, rc - uSize - 6.0, me.y); m = smoothstep(rf - 2.5, rf + 2.5, r + (roll - 0.5) * 5.0); }
          }
          // (new fog lies in patches, with clear ground between; old fog is one body)
          float least = mix(0.06, 0.5, clamp(age - 0.7, 0.0, 1.0));
          least = mix(least, 0.95, me.z);   // (a surge leaves no clear ground)
          float high = tall(age) * (least + (1.55 - least) * smoothstep(mix(0.4, 0.24, least * 2.0), mix(0.64, 0.76, least * 2.0), roll)) * (1.0 + 0.3 * glass);
          float y = q.y - groundAt(q.xz);
          float v = 1.0 - smoothstep(0.4 * high, high, y);
          float body = texture(uNoise, q * vec3(0.047, 0.075, 0.047) + wind * 0.047).r;
          float fine = texture(uNoise, q * 0.15 - wind * 0.22).r;
          float billow = smoothstep(0.26, 0.74, mix(body, fine, 0.35));
          float br = mix(uBreak.x, uBreak.y, clamp((age - 0.8) / 2.0, 0.0, 1.0));
          float shape = clamp((v - (1.0 - billow) * br) / (1.0 - br * 0.5), 0.0, 1.0);
          shape = max(shape, 0.62 * v * me.z);
          float dens = byAge(uDense, max(age, 1.0)) * min(age, 1.0) * shape * m * (1.0 + 0.6 * glass);
          if (dens <= 0.0005) continue;

          // its own shadow: darker the deeper under its top, and on the side of each billow that is turned from the sun
          float under = max(high - y, 0.0) * byAge(uDense, max(age, 1.0)) * (0.35 + 0.65 * shape);
          float deep = exp(-under * 0.45);
          float rollSun = texture(uNoise, vec3(q.x + uSunDir.x * 5.0, 0.0, q.z + uSunDir.z * 5.0) * 0.011 + vec3(wind.x, uTime * 0.004, wind.z) * 0.011).r;
          float bodySun = texture(uNoise, (q + uSunDir * 1.7) * vec3(0.047, 0.075, 0.047) + wind * 0.047).r;
          float facing = clamp(0.5 + (body - bodySun) * 3.2 + (roll - rollSun) * 2.4, 0.0, 1.0);
          vec3 body3 = mix(mix(uDeep, uThick, deep * (0.45 + 0.55 * facing)), uThin, uThinMix * (1.0 - smoothstep(0.0, 0.3, dens)));
          vec3 L = body3 * (uAmbient * mix(0.35, 1.0, deep) + uSun * sunward * deep * (0.15 + 1.7 * facing) + uGlow * (0.4 + 1.2 * billow));
          float al = 1.0 - exp(-dens * dt);
          lit += T * al * L;
          T *= 1.0 - al;
          if (T < 0.012) break;
        }
      }
    }
    t = tEnd;
    if (t >= t1 || T < 0.012) break;
    cell += step6(out6);
  }
  gl_FragColor = vec4(lit, T);
}`;

/** Each fog pixel's depth, once: its block's nearest and farthest in turn, a checkerboard (raw depth, 0–1). */
export const LOW = /* glsl */ `
uniform sampler2D tDepth;
uniform int uK;
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy), last = textureSize(tDepth, 0) - 1, from = cell * uK;
  bool far = ((cell.x + cell.y) & 1) == 1;
  float pick = far ? 0.0 : 1.0;
  for (int j = 0; j < 4; j++) {
    if (j >= uK) break;
    for (int i = 0; i < 4; i++) {
      if (i >= uK) break;
      float d = texelFetch(tDepth, min(from + ivec2(i, j), last), 0).r;
      pick = far ? max(pick, d) : min(pick, d);
    }
  }
  gl_FragColor = vec4(pick, 0.0, 0.0, 1.0);
}`;

/** Depth-aware bilateral upsample and composite of the reduced-resolution fog over the scene. */
export const COMPOSITE = /* glsl */ `
uniform sampler2D tDiffuse, tFog, tDepth, tLow;
uniform vec2 uNearFar;
uniform int uK;
float metres(float d) { return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (d * 2.0 - 1.0) * (uNearFar.y - uNearFar.x)); }
void main() {
  // The fog is drawn at a lower resolution than the scene. Each pixel takes it from the fog pixels round it that lie at
  // its own depth (each fog pixel's depth as LOW chose it, the one its fog was walked to), so a trunk in front of the fog
  // keeps a clean edge; the same blend smooths the grain. Where none lies at its depth, the one nearest its depth.
  ivec2 p = min(ivec2(gl_FragCoord.xy), textureSize(tDepth, 0) - 1), last = textureSize(tLow, 0) - 1;
  float z0 = metres(texelFetch(tDepth, p, 0).r), tol = 0.015 * z0 + 0.04;
  ivec2 cell = p / uK;
  vec2 at = (vec2(p) + 0.5) / float(uK);   // the pixel's middle, in fog pixels
  vec4 fog = vec4(0.0), best = vec4(0.0, 0.0, 0.0, 1.0);
  float sum = 0.0, alike = 0.0, nearest = 1e30;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 c = clamp(cell + ivec2(i, j), ivec2(0), last);
      vec2 d = at - (vec2(c) + 0.5);
      float dz = (metres(texelFetch(tLow, c, 0).r) - z0) / tol;
      float same = 1.0 / (1.0 + dz * dz * dz * dz), w = exp(-dot(d, d) * 0.9) * same;
      vec4 f = texelFetch(tFog, c, 0);
      fog += f * w; sum += w; alike += same;
      if (abs(dz) < nearest) { nearest = abs(dz); best = f; }
    }
  }
  // (one fog pixel at its depth is enough; with none, the nearest depth's: never the leftovers of weights gone to nothing)
  fog = mix(best, fog / max(sum, 1e-12), smoothstep(0.02, 0.2, alike));
  if (any(isnan(fog)) || any(isinf(fog))) fog = vec4(0.0, 0.0, 0.0, 1.0);   // (a broken fog pixel shows the scene as it is)
  fog = vec4(max(fog.rgb, 0.0), clamp(fog.a, 0.0, 1.0));
  vec4 base = texelFetch(tDiffuse, p, 0);
  gl_FragColor = vec4(base.rgb * fog.a + fog.rgb, base.a);
}`;
