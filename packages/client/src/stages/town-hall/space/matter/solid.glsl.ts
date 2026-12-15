import { PieceKind } from '../geometry/piece.ts';

/**
 * MATERIAL: what a surface looks like once it is solid. Needs COMMON_GLSL,
 * TRANSMISSION_GLSL, the matter varyings (vWorld, vUv, vSeed, vKind, vFace),
 * tNoise, uTime and uRingRadius.
 *
 * The matter is unlit by any lamp of ours. It is dark glass more than stone:
 * black where nothing stands behind it, and where light does, that light comes
 * through it, most where it is thin (toward its edges) and where it is clear.
 * On it lie a thin film of oil in veins, the light around it mirrored in its
 * polish, light caught along its edges, and the ring's white light.
 */
export const SOLID_GLSL = /* glsl */ `
uniform float uRingRadius;

const vec3 RING_WHITE = vec3(1.0, 0.965, 0.92);

// Light the matter picks up from the ring and from the code around it.
vec3 ambientLight(vec3 N) {
  vec3 toRing = vec3(0.0, 0.4, 0.0) - vWorld;
  float d2 = dot(toRing, toRing);
  float fromRing = max(dot(N, toRing * inversesqrt(d2)), 0.0) * 4.0 / (uRingRadius * uRingRadius + d2);
  // The code stands everywhere, so its light has no direction: a soft wash, pooled near the floor,
  // and a little more on whatever faces up into the shafts.
  float wash = 0.0015 + 0.006 * max(N.y, 0.0) + 0.005 * exp(-max(vWorld.y, 0.0) * 0.10);
  return RING_WHITE * fromRing + LILAC * wash;
}

// What a polished surface mirrors: the columns of light standing all around, low on the horizon.
// There is no environment map; the space is the same in every direction, so a streaked band will do.
vec3 mirroredLight(vec3 N, vec3 V, float gloss) {
  vec3 R = reflect(-V, N);
  float around = atan(R.x, R.z);
  float streak = texture(tNoise, vec2(around * 2.6 + vSeed * 3.0, 0.31 + R.y * 0.03)).r;
  streak = smoothstep(0.62, 0.92, streak);
  float low = exp(-abs(R.y) * 1.8);
  return mix(VIOLET, PALE, streak * streak) * (0.02 + 1.5 * streak * streak) * low * gloss;
}

// The light behind the matter, coming through it. A slab is thinnest toward its edges, so light wraps round
// them; in places it is clearer; and some slabs are reeded, which draws the light behind into upright slivers.
// 'clear' 0..1 is where this face is clearer than the rest.
vec3 lightBehind(vec3 N, float facing, float clear) {
  if (uTransmit < 0.001) return vec3(0.0);
  float toEdge = vFace.x > 0.0 ? max(min(min(vUv.x, vFace.x - vUv.x), min(vUv.y, vFace.y - vUv.y)), 0.0) : 6.0;
  float thin = fallOff(0.0, 3.2, toEdge);
  thin *= thin;
  // Reeded glass: only where the reeds are wider than a pixel or two, or they would shimmer.
  float reeds = step(0.45, vSeed) * fallOff(0.5, 1.6, fwidth(vUv.x) * 7.0);
  float reed = sin(vUv.x * 7.0) * reeds;
  vec2 bend = (viewMatrix * vec4(N, 0.0)).xy * 0.022 + vec2(reed * 0.011, 0.0);
  float amount = (0.03 + 0.5 * thin + 0.5 * clear) * mix(0.4, 1.0, facing);
  float frost = clamp(0.7 - 0.4 * thin - 0.6 * clear, 0.0, 1.0);
  // Thick glass keeps the shadow's colours, violet in one slab and blue in the next; thin glass lets the light through white.
  vec3 deep = mix(vec3(0.30, 0.22, 0.80), vec3(0.14, 0.30, 0.85), smoothstep(0.35, 0.65, fract(vSeed * 7.3)));
  vec3 tint = mix(deep, vec3(0.96, 0.95, 1.0), clamp(0.75 * thin + 0.7 * clear, 0.0, 1.0));
  return lightThrough(bend, frost) * tint * amount * uTransmit * (1.0 + 0.25 * reed);
}

// Glossy black stone. Most of it stays black. A thin film of oil lies on it in
// places: fine veins, and a faint sheen hugging them, whose colour depends on the
// angle it is seen at, as a thin film's does (violet head-on, through pink, to
// orange and white at a glancing angle).
vec3 shadeStone(vec3 N, vec3 V, float fresnel, float facing) {
  vec2 q = vUv * 0.13 + vSeed * vec2(19.0, 7.0);
  vec4 slow = texture(tNoise, q * 0.11);
  vec2 flow = vec2(q.x + q.y * 0.55, (q.y - q.x * 0.55) * 0.22);
  vec2 curl = (slow.rg - 0.5) * 0.4;
  vec4 mid = texture(tNoise, flow + curl);
  vec4 fine = texture(tNoise, flow * 2.6 - curl);

  float gather = smoothstep(0.56, 0.82, slow.a);                         // the fifth of the surface the oil lies on
  float ridge = 1.0 - abs(mid.b * 2.0 - 1.0);
  float vein = smoothstep(0.90, 0.995, ridge) * gather;
  float hair = smoothstep(0.93, 0.998, 1.0 - abs(fine.b * 2.0 - 1.0)) * gather * 0.5;
  float sheen = smoothstep(0.45, 0.95, ridge) * gather;

  float thickness = mid.r * 0.30 + fine.g * 0.16;
  vec3 oil = iridescence((1.0 - facing) * 0.62 + thickness * 1.25);

  // Whatever stands close behind the ring is the agent's backdrop: there the oil is nearly still, so the agent reads against black.
  float backdrop = fallOff(13.0, 26.0, abs(vWorld.x)) * fallOff(8.0, 24.0, vWorld.y) * fallOff(-8.0, -2.0, vWorld.z) * fallOff(50.0, 70.0, -vWorld.z);
  sheen *= 1.0 - 0.9 * backdrop;
  vein *= 1.0 - 0.9 * backdrop;
  hair *= 1.0 - 0.9 * backdrop;

  vec3 color = vec3(0.0016, 0.0012, 0.003);
  color += oil * sheen * sheen * (0.05 + 0.30 * fresnel + 0.10 * fine.r);
  color += mix(oil, vec3(1.0), 0.3) * (vein * 0.7 + hair * 0.55) * (0.45 + 0.9 * fresnel + 0.5 * fine.r);
  // A thin film over the whole polished face shows where the light glances off it.
  color += iridescence((1.0 - facing) * 0.9 + slow.g * 0.35 + vSeed) * fresnel * (0.025 + 0.05 * slow.r);
  // Polished: it mirrors the light around it, most at a glancing angle; where the oil lies, the film tints it.
  color += mirroredLight(N, V, 0.03 + 0.97 * fresnel) * mix(vec3(1.0), oil * 1.6, sheen);
  color += ambientLight(N);
  // Where the oil lies the glass is clouded; elsewhere a slow field decides where it is clear.
  // It is clear in tall bands, like glass poured unevenly: the same upright grain as the light itself.
  float band = texture(tNoise, vUv * vec2(0.021, 0.0035) + vSeed * vec2(3.0, 11.0)).g;
  float clear = smoothstep(0.52, 0.86, band) * (1.0 - 0.7 * gather);
  color += lightBehind(N, facing, clear) * (1.0 - 0.5 * backdrop);
  return color;
}

// Light caught along the edges of a face: what draws a slab's outline out of the dark.
// 'toEdge' is the distance to the nearest edge of the face, in metres.
vec3 bevelLight(float toEdge, float fresnel) {
  float rim = 1.6 * fallOff(0.0, 0.10, toEdge) + 0.4 * fallOff(0.0, 0.9, toEdge) * fallOff(0.0, 0.9, toEdge);
  // Uneven along the edge: an even outline would read as drawing, not light.
  float run = texture(tNoise, vWorld.xy * 0.021 + vWorld.zx * 0.017 + vSeed).g;
  float catchLight = smoothstep(0.30, 0.75, run) * (0.25 + 0.75 * exp(-max(vWorld.y, 0.0) * 0.022));
  return mix(VIOLET, PALE, 0.25 + 0.75 * fresnel) * rim * catchLight * (0.5 + 1.5 * fresnel);
}

// A wall of racks: units with vents, status lights, and a strip of light under every tier.
vec3 shadeRack(vec3 N, vec3 V, float fresnel) {
  const vec2 UNIT = vec2(1.15, 0.27);
  const float TIER = 3.24; // twelve units
  vec2 g = vUv / UNIT;
  vec2 id = floor(g);
  vec2 f = fract(g);
  vec2 px = fwidth(vUv) / UNIT;
  // Detail finer than a pixel is replaced by its average, so far racks do not sparkle.
  float near = fallOff(0.2, 0.6, px.y);

  float post = fallOff(0.03, 0.05, min(f.x, 1.0 - f.x));                    // uprights between racks
  float plate = smoothstep(0.08, 0.16, f.y) * fallOff(0.84, 0.92, f.y);     // a unit's front plate
  float unitTone = hash21(id + vSeed * 31.0);
  float vents = 0.5 + 0.5 * sin(f.y * 6.2832 * 5.0);
  vec3 color = vec3(0.004, 0.0035, 0.008) * mix(0.75, plate * (0.45 + 0.8 * unitTone) * (0.8 + 0.2 * vents), near);
  color *= 1.0 - 0.7 * post;

  // Status lights: a few per unit, each holding its state for a while. Mostly pale, some violet, rarely amber.
  float lights = 0.0;
  vec3 lightColor = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float h = hash21(id * 1.7 + fk * 13.0 + vSeed * 5.0);
    float held = floor(uTime * mix(0.15, 1.2, h) + h * 20.0);
    float on = step(0.52, hash21(id + fk * 3.0 + held * 0.61));
    vec2 at = vec2(0.10 + 0.075 * fk + 0.5 * step(0.8, h), 0.5);
    float dot_ = fallOff(0.010, 0.026, length((f - at) * UNIT));
    vec3 c = mix(PALE, VIOLET * 1.4, step(0.6, h));
    c = mix(c, vec3(1.0, 0.45, 0.12), step(0.93, h));
    lights += dot_ * on;
    lightColor += c * dot_ * on;
  }
  color += lightColor * 3.0 * near;
  color += LILAC * 0.02 * (1.0 - near) * unitTone;

  // The strip of light under each tier: the long horizontals of the corridor.
  float tier = vUv.y / TIER;
  float toStrip = abs(fract(tier) - 0.5) * TIER;
  float strip = smoothstep(TIER * 0.5 - 0.045, TIER * 0.5 - 0.02, toStrip) * step(abs(N.y), 0.5);
  float stripGap = smoothstep(0.0, 0.08, abs(fract(vUv.x / (UNIT.x * 4.0)) - 0.5) - 0.03);
  color += mix(LILAC, PALE, 0.6) * strip * stripGap * (0.5 + 0.5 * hash11(floor(tier) + vSeed * 9.0));

  // The fronts are glass and metal: they mirror the light too, more dimly.
  color += mirroredLight(N, V, 0.01 + 0.07 * fresnel) * (0.4 + 0.6 * unitTone);
  color += ambientLight(N);
  return color;
}

// A surface that gives light.
vec3 shadeEmitter() {
  float cell = 0.9 + 0.1 * step(0.08, fract(vUv.x / 1.5));
  return mix(LILAC, PALE, 0.5) * 2.2 * cell;
}

vec3 shadeSolid(vec3 N, vec3 V, float fresnel, float facing) {
  if (vKind > ${PieceKind.Emitter - 0.5}) return shadeEmitter();
  if (vKind > ${PieceKind.Rack - 0.5}) return shadeRack(N, V, fresnel);
  return shadeStone(N, V, fresnel, facing);
}
`;
