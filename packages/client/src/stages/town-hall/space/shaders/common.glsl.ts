/** Hashes, a safe Gaussian and the space's palette. Shared by every shader of the space. */
export const COMMON_GLSL = /* glsl */ `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

// exp(-x^2) without pow(): pow() of a negative base is undefined (NaN on AMD).
float gauss(float x) {
  return exp(-x * x);
}

// 1 below lo, 0 above hi. smoothstep with reversed edges is undefined in GLSL.
float fallOff(float lo, float hi, float x) {
  return 1.0 - smoothstep(lo, hi, x);
}

// The host's voice as it passes a point 'reach' metres from the ring: a wave of light running outward, and its afterglow.
// voice.x = seconds since the host began to speak, voice.y = how strongly.
float voiceAt(vec2 voice, float reach) {
  float wave = gauss((reach - voice.x * 38.0) / 16.0);
  return voice.y * exp(-voice.x * 0.55) * (0.35 + 1.4 * wave);
}

const vec3 VIOLET = vec3(0.36, 0.16, 1.0);
const vec3 LILAC = vec3(0.62, 0.43, 1.0);
const vec3 PALE = vec3(0.93, 0.90, 1.0);
// What white light parts into at its edges, here: blue to one side, lilac-pink to the other. Never the full rainbow.
const vec3 COOL_FRINGE = vec3(0.20, 0.42, 1.0);
const vec3 WARM_FRINGE = vec3(0.86, 0.36, 1.0);

// Oil on dark stone: violet, through pink and white, to orange, and back through indigo.
vec3 iridescence(float t) {
  t = fract(t);
  vec3 c = mix(vec3(0.22, 0.07, 0.85), vec3(0.80, 0.36, 1.0), smoothstep(0.0, 0.28, t));
  c = mix(c, vec3(1.0, 0.92, 0.96), smoothstep(0.28, 0.46, t));
  c = mix(c, vec3(1.0, 0.48, 0.13), smoothstep(0.46, 0.58, t));
  c = mix(c, vec3(0.07, 0.11, 0.50), smoothstep(0.62, 0.82, t));
  return mix(c, vec3(0.22, 0.07, 0.85), smoothstep(0.84, 1.0, t));
}
`;
