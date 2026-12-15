import { AdditiveBlending, GLSL3, ShaderMaterial } from 'three';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { MATERIALISE_GLSL, PHASES_GLSL, TEAR_GLSL } from './materialise.glsl.ts';
import type { MatterUniforms } from './matter-material.ts';

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uGlitch;
in float aSeed;
out vec3 vWorld;
flat out float vSeed;
${COMMON_GLSL}
${TEAR_GLSL}
void main() {
  vWorld = tear(position, aSeed);
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGlitch;
uniform float uPresence;
uniform float uUnrest;
uniform float uLight;
uniform float uHazeDensity;
in vec3 vWorld;
flat in float vSeed;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
${MATERIALISE_GLSL}
${PHASES_GLSL}
void main() {
  if (vWorld.y < 0.0) discard;
  vec3 phase = phases(materialise(vWorld, vSeed));
  // The outline is the first thing computed and the last to go; on solid matter it is only a glint.
  float along = dot(vWorld, vec3(0.31, 0.47, 0.23));
  // On solid matter an edge catches the light in stretches, never as an even outline, and less the higher it is.
  float caught = 0.5 + 0.5 * sin(along * 0.23 + vSeed * 40.0) * sin(along * 0.071 + vSeed * 13.0);
  float onSolid = (0.03 + 1.5 * caught * caught * caught) * (0.3 + 0.7 * exp(-max(vWorld.y, 0.0) * 0.02));
  float light = 0.55 * phase.x + 1.0 * phase.y + onSolid * phase.z;
  // Light runs along an edge.
  light *= 0.75 + 0.6 * gauss((fract(along * 0.05 - uTime * 0.11 + vSeed) - 0.5) * 6.0);
  float thin = exp(-distance(vWorld, cameraPosition) * uHazeDensity * 2.0);
  fragColor = vec4(mix(LILAC, PALE, max(phase.y, 0.6 * phase.z)) * light * 1.3 * thin * uLight, 1.0);
}`;

/**
 * The hairlines along every hard edge of a state: the drawing the matter is
 * computed from. Additive, read against the depth of the faces.
 */
export function createEdgeMaterial(shared: SharedUniforms, own: MatterUniforms): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: shared.uTime, uGlitch: shared.uGlitch, uHazeDensity: shared.uHazeDensity, ...own },
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
}
