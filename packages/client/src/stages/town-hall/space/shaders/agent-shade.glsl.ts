import { ORB_HEIGHT, ORB_RADIUS } from '../layout.ts';

/**
 * Light is kept off whatever stands behind the agent on screen, the way a
 * flag keeps a lamp off the wall behind an actor: the agent is white and
 * self-lit, and it only reads against the dark. It works from the camera the
 * pass is drawn through, so it holds in every shot and in the floor's
 * reflection.
 *
 * AGENT_SHADE_VERTEX declares the varyings and `agentShadeVertex(clip)`, to be
 * called with gl_Position; AGENT_SHADE_FRAGMENT gives `agentShade()`, 1 away
 * from the agent and less behind it.
 */
export const AGENT_SHADE_VERTEX = /* glsl */ `
out vec2 vShadeAt;      // this vertex on screen, in units of the picture's height
flat out vec3 vShadeBy; // xy: the agent on screen, in the same units; z: its radius there

void agentShadeVertex(vec4 clip) {
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec4 agent = projectionMatrix * viewMatrix * vec4(0.0, ${ORB_HEIGHT.toFixed(3)}, 0.0, 1.0);
  float w = max(agent.w, 0.05);
  vShadeAt = clip.xy / max(clip.w, 1e-4) * vec2(aspect, 1.0);
  // Behind the camera there is no agent to keep clear of.
  vShadeBy = vec3(agent.xy / w * vec2(aspect, 1.0), agent.w > 0.05 ? ${ORB_RADIUS.toFixed(3)} * projectionMatrix[1][1] / w : 0.0);
}
`;

export const AGENT_SHADE_FRAGMENT = /* glsl */ `
in vec2 vShadeAt;
flat in vec3 vShadeBy;

float agentShade() {
  if (vShadeBy.z <= 0.0) return 1.0;
  float away = length(vShadeAt - vShadeBy.xy) / vShadeBy.z;
  // Only where the agent is large enough on screen to be read: in a shot of the whole space the
  // shade would be a dark smudge in the light, and the agent is a speck either way.
  float held = smoothstep(0.04, 0.10, vShadeBy.z);
  return mix(1.0, mix(0.16, 1.0, smoothstep(1.0, 4.2, away)), held);
}
`;
