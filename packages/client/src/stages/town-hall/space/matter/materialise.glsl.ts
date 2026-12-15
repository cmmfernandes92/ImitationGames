/**
 * How matter is computed into existence. Shared by the faces and the edges of
 * a state, so both follow the same front. Needs COMMON_GLSL and the uniforms
 * uTime, uPresence, uGlitch, uUnrest.
 *
 * `materialise()` returns 0 (absent) to 1 (solid) for a point of a piece.
 * Along the way the point is CODE, then INTERMEDIATE (wireframe), then
 * MATERIAL; `phases()` (PHASES_GLSL) gives the weight of each, and they overlap.
 */
export const MATERIALISE_GLSL = /* glsl */ `
// Share of the 0..1 presence it takes one point to go from absent to solid.
const float FRONT = 0.36;
// Size of the blocks the front advances in: it is computed, so it moves in steps.
const float BLOCK = 4.5;

float materialise(vec3 world, float seed) {
  vec3 block = floor(world / BLOCK);
  float order = 0.5 * seed + 0.3 * hash31(block + seed * 13.0) + 0.2 * clamp(world.y / 100.0, 0.0, 1.0);
  float m = clamp((uPresence - order * (1.0 - FRONT)) / FRONT, 0.0, 1.0);

  // At rest the space is never quite still: now and then a piece slips back toward code.
  float slip = sin(uTime * (0.19 + 0.27 * seed) + seed * 50.0) * sin(uTime * 0.13 + seed * 17.0);
  m -= uUnrest * smoothstep(0.72, 0.98, slip) * 0.62 * m;

  // While the space is glitching, whole blocks flicker between phases.
  float jitter = hash31(block + floor(uTime * 11.0) * 0.37 + seed) - 0.5;
  m += uGlitch * jitter * 0.55 * step(0.001, uPresence);
  return clamp(m, 0.0, 1.0);
}

`;

/**
 * The three phases of anything that is computed into existence, for a progress
 * m in 0..1: x = code, y = intermediate (wire), z = material (solid). They
 * overlap. Needs COMMON_GLSL.
 */
export const PHASES_GLSL = /* glsl */ `
vec3 phases(float m) {
  return vec3(
    smoothstep(0.0, 0.10, m) * fallOff(0.40, 0.60, m),
    smoothstep(0.26, 0.44, m) * fallOff(0.80, 0.97, m),
    smoothstep(0.58, 0.92, m));
}
`;

/** The vertex side of a glitch. Needs COMMON_GLSL and the uniforms uTime, uGlitch. */
export const TEAR_GLSL = /* glsl */ `
// A piece torn out of place for a few frames while the space is glitching.
vec3 tear(vec3 position, float seed) {
  float tick = floor(uTime * 9.0);
  float torn = step(1.0 - 0.3 * uGlitch, hash21(vec2(seed * 311.0, tick)));
  vec3 dir = vec3(hash21(vec2(seed * 7.0, tick)) - 0.5, 0.0, hash21(vec2(tick, seed * 3.0)) - 0.5);
  return position + dir * torn * uGlitch * 2.4;
}
`;
