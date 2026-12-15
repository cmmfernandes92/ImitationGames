/** The full-screen quad's vertex shader. */
export const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** One direction of a wide Gaussian: 5 taps doing the work of 9, `uDir` apart (a `uDir` of 0 copies). */
export const BLUR = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
  vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2307692308;
  sum += texture2D(tDiffuse, vUv + o1).rgb * 0.3162162162;
  sum += texture2D(tDiffuse, vUv - o1).rgb * 0.3162162162;
  sum += texture2D(tDiffuse, vUv + o2).rgb * 0.0702702703;
  sum += texture2D(tDiffuse, vUv - o2).rgb * 0.0702702703;
  gl_FragColor = vec4(sum, 1.0);
}`;

/**
 * Lays the blur in from outside the subjects (sharp on them, heavy towards the frame's edges, heavier for what is
 * nearer or farther than they are) and darkens what is not a subject. `uOuter` must be more than 0.
 */
export const COMPOSITE = /* glsl */ `
uniform sampler2D tDiffuse, tLight, tBlur, tDepth;
uniform float uAmount, uBlur, uDim, uFlat, uBand, uSoft, uNear, uFar, uAspect, uOuter;
uniform vec4 uA, uB;   // a subject: where it is on screen (xy), its radius there in frame heights (z), its distance (w); z = 0: none
varying vec2 vUv;
float viewDistance(float depth) { return (uNear * uFar) / (uFar - depth * (uFar - uNear)); }
// how far outside a subject this pixel is: 0 on it, 1 well away, on screen and in depth
vec2 away(vec4 s, float d) {
  if (s.z <= 0.0) return vec2(1.0);
  float r = length((vUv - s.xy) * vec2(uAspect, 1.0));
  float screen = smoothstep(s.z, s.z + uOuter, r);
  float off = clamp((abs(d - s.w) - uBand) / uSoft, 0.0, 1.0);
  return vec2(screen, off);
}
void main() {
  vec3 sharp = texture2D(tDiffuse, vUv).rgb;
  float d = viewDistance(texture2D(tDepth, vUv).r);
  vec2 a = away(uA, d), b = away(uB, d);
  vec2 w = a.x < b.x ? a : b;                       // the nearer subject on screen decides
  float level = w.x * (0.55 + 0.45 * w.y) * uAmount * uBlur;
  vec3 c = sharp;
  if (level > 0.001) {
    vec3 light = texture2D(tLight, vUv).rgb, heavy = texture2D(tBlur, vUv).rgb;
    c = level < 0.5 ? mix(sharp, light, level * 2.0) : mix(light, heavy, level * 2.0 - 1.0);
  }
  // what is not a subject goes dark: all of it a little and the frame's edges more, or (uFlat) all of it alike
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float edge = mix(0.45 + 0.55 * smoothstep(0.25, 0.95, length(p)), 1.0, uFlat);
  c *= 1.0 - uDim * uAmount * w.x * edge;
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;
