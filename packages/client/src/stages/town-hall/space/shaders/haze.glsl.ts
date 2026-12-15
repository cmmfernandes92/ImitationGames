/**
 * The haze the space stands in: thicker with distance, pooled low over the
 * floor. Needs `uniform vec3 uHazeColor` and `uniform float uHazeDensity`.
 * Returns rgb = the haze's own light at that point, a = how much of the
 * surface it has swallowed.
 */
export const HAZE_GLSL = /* glsl */ `
vec4 hazeAt(vec3 world, vec3 eye) {
  float amount = 1.0 - exp(-distance(world, eye) * uHazeDensity);
  float low = exp(-max(world.y, 0.0) * 0.03);
  return vec4(uHazeColor * mix(0.18, 1.0, low), amount);
}
`;
