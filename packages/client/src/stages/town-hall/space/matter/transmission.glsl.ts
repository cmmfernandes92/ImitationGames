/**
 * Light passing through matter. Needs COMMON_GLSL and the uniforms tBack,
 * uBack and uTransmit (shared-uniforms.ts): the picture of the light standing
 * in the space with nothing in front of it (space/light/back-light.ts).
 *
 * `lightThrough` is that light as seen through a pane at this fragment:
 * displaced by `bend` (in screen units), blurred by `frost` (0 = clear glass,
 * 1 = thick and milky), and parted a little into its colours, the cool to one
 * side and the warm to the other, so every bright streak behind the pane has
 * a blue edge and a lilac one.
 */
export const TRANSMISSION_GLSL = /* glsl */ `
uniform sampler2D tBack;
uniform vec4 uBack;
uniform float uTransmit;

vec3 lightThrough(vec2 bend, float frost) {
  vec2 uv = gl_FragCoord.xy * uBack.xy;
  uv.y = uv.y * uBack.z + uBack.w;
  uv += bend;
  float blur = 0.5 + 3.6 * frost;
  vec2 part = vec2(0.0030 + 0.0075 * frost, 0.0);
  vec3 cool = textureLod(tBack, uv - part, blur).rgb;
  vec3 core = textureLod(tBack, uv, blur).rgb;
  vec3 warm = textureLod(tBack, uv + part, blur).rgb;
  return (cool * COOL_FRINGE + core + warm * WARM_FRINGE) * 0.52;
}
`;
