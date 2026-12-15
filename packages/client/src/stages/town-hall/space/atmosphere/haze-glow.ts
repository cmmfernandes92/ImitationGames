import { AdditiveBlending, DoubleSide, GLSL3, Mesh, ShaderMaterial } from 'three';
import { SPACE_REACH } from '../layout.ts';
import { AGENT_SHADE_FRAGMENT, AGENT_SHADE_VERTEX } from '../shaders/agent-shade.glsl.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { STANDING_QUAD_GLSL, standingQuads, type StandingQuad } from './standing-quads.ts';

/** One ring of haze banks around the ring. */
interface BankRing {
  radius: number;
  count: number;
  height: number;
  /** 0..1: how bright its banks are. */
  light: number;
}

// There is little haze, and it is lit in few places: most of the space is black. A bank is light
// seen through a gap, not fog. The outermost ring closes the space.
const RINGS: readonly BankRing[] = [
  { radius: 46, count: 8, height: 44, light: 0.16 },
  { radius: 70, count: 9, height: 70, light: 0.3 },
  { radius: SPACE_REACH * 1.03, count: 9, height: 110, light: 0.5 },
];

/** Share of the banks that are lit at all. */
const LIT = 0.4;

/** Banks of lit haze. The one on the far axis (-z) is the hot one: it is where the eye is led. */
function banks(): StandingQuad[] {
  return RINGS.flatMap((ring, r) =>
    Array.from({ length: ring.count }, (_, i) => {
      const angle = ((i + (r % 2) * 0.5) / ring.count) * Math.PI * 2;
      const onAxis = r === RINGS.length - 1 && i === 0;
      const pick = (i * 0.618 + r * 0.37) % 1;
      const uneven = 0.8 + 0.2 * Math.sin(i * 2.4 + r);
      return {
        x: -Math.sin(angle) * ring.radius * uneven,
        y: 0,
        z: -Math.cos(angle) * ring.radius * uneven,
        width: ((Math.PI * 2 * ring.radius) / ring.count) * (onAxis ? 0.9 : 1.3),
        height: ring.height * (onAxis ? 1.3 : uneven),
        seed: ring.light * (onAxis ? 2.1 : pick < LIT ? 1.4 + pick : 0.07),
      };
    }),
  );
}

const VERTEX = /* glsl */ `
uniform vec2 uVoice;
uniform float uHush;
${STANDING_QUAD_GLSL}
${COMMON_GLSL}
out vec2 vAt; // -1..1 across, 0..1 up
out vec3 vWorld;
flat out float vLight;
${AGENT_SHADE_VERTEX}
void main() {
  vWorld = standingQuad();
  vAt = vec2(position.x * 2.0, position.y);
  // A bank the camera stands in would only grey the picture: it fades out as the camera nears.
  vLight = aSeed * smoothstep(12.0, 26.0, distance(cameraPosition.xz, aFoot.xz));
  // Seen from above, a bank shows itself for the flat card it is: it fades as the camera climbs past it.
  vLight *= 1.0 - smoothstep(0.35, 0.9, cameraPosition.y / aSize.y);
  // The haze breathes when the host speaks and thins in the host's silence.
  vLight *= (1.0 + 1.1 * voiceAt(uVoice, length(aFoot.xz))) * (1.0 - 0.4 * uHush);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  agentShadeVertex(gl_Position);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uLight;
uniform sampler2D tNoise;
in vec2 vAt;
in vec3 vWorld;
flat in float vLight;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
${AGENT_SHADE_FRAGMENT}
void main() {
    // Hottest a little above the floor, so what stands on the floor (the ring) is seen against its darker foot.
  float rise = vAt.y < 0.1 ? gauss((vAt.y - 0.1) / 0.13) : exp(-(vAt.y - 0.1) * 3.6);
  float body = gauss(vAt.x * 2.5) * rise;
  // The haze hangs in vertical curtains that drift very slowly.
  float curtain = texture(tNoise, vec2(vWorld.x * 0.011 + vWorld.z * 0.007, vAt.y * 0.12 + uTime * 0.004)).r;
  float cloud = texture(tNoise, vWorld.xy * 0.006 + vec2(uTime * 0.003, vWorld.z * 0.004)).g;
  float light = body * (0.14 + 1.7 * curtain * curtain * curtain) * (0.45 + 1.0 * cloud);
  // Saturated violet, and white only where it is hottest.
  vec3 color = mix(VIOLET * 0.9, PALE, smoothstep(0.45, 1.1, body * vLight)) * light * vLight;
  // The veils carry the light now; the haze is only the shadow's colour hanging between them.
  fragColor = vec4(color * uLight * 0.6 * agentShade(), 1.0);
}`;

/** The lit haze at the edge of the space. Additive, behind everything, so matter stands against it as silhouette. */
export class HazeGlow {
  readonly object: Mesh;
  private readonly material: ShaderMaterial;

  constructor(shared: SharedUniforms) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTime: shared.uTime, tNoise: shared.tNoise, uVoice: shared.uVoice, uHush: shared.uHush, uLight: { value: 1 } },
      side: DoubleSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.object = new Mesh(standingQuads(banks()), this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = -1;
    this.object.name = 'haze glow';
  }

  setLight(light: number): void {
    this.material.uniforms.uLight!.value = light;
  }
}
