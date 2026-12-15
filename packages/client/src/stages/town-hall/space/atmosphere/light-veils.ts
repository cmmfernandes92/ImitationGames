import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Mesh, ShaderMaterial } from 'three';
import { SPACE_REACH } from '../layout.ts';
import { AGENT_SHADE_FRAGMENT, AGENT_SHADE_VERTEX } from '../shaders/agent-shade.glsl.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { createRng } from '../../util/rng.ts';

/** One veil: an upright sheet of light standing in the space. */
interface Veil {
  /** Where its foot is, at the middle of its width. */
  x: number;
  z: number;
  /** The way it faces, in radians about the vertical: 0 faces the camera's side of the space (+z). */
  yaw: number;
  width: number;
  height: number;
  /** 0..1 and more: how bright it is. */
  light: number;
}

/**
 * Where the veils stand. The shots look from +z down the long axis toward -z, so most veils stand across
 * that axis, at many depths: far ones are seen through the architecture's openings, near ones cross it.
 * None stands in the arena, or between the ring and the camera.
 */
function veils(): Veil[] {
  const composed: Veil[] = [
    // The far light, down the long axis: what every arch and corridor frames.
    { x: 1.5, z: -66, yaw: 0.04, width: 44, height: 150, light: 1.5 },
    { x: -9, z: -88, yaw: -0.12, width: 70, height: 170, light: 1.2 },
    { x: 20, z: -96, yaw: 0.2, width: 60, height: 160, light: 0.9 },
    // Either side of the nave, half-way down it, turned in toward the axis.
    { x: -33, z: -38, yaw: 0.5, width: 30, height: 120, light: 0.95 },
    { x: 35, z: -44, yaw: -0.45, width: 34, height: 135, light: 1.05 },
    { x: -52, z: -66, yaw: 0.7, width: 44, height: 150, light: 0.8 },
    { x: 56, z: -60, yaw: -0.75, width: 40, height: 140, light: 0.8 },
    // Close to the ring, off to the sides, behind the first slabs.
    { x: -30, z: -6, yaw: 0.9, width: 22, height: 100, light: 0.26 },
    { x: 33, z: -12, yaw: -1.0, width: 24, height: 110, light: 0.24 },
    // Beside and behind the camera: for the floor, the reverse angles and the drift.
    { x: -44, z: 26, yaw: 1.9, width: 34, height: 120, light: 0.7 },
    { x: 46, z: 30, yaw: -2.0, width: 36, height: 130, light: 0.7 },
    { x: 4, z: 78, yaw: 3.1, width: 60, height: 150, light: 0.8 },
  ];
  // And a loose ring of them far out, where the space ends in light.
  const rng = createRng(0x7e11);
  const far: Veil[] = Array.from({ length: 7 }, (_, i) => {
    const angle = ((i + 0.5 + (rng() - 0.5) * 0.5) / 7) * Math.PI * 2;
    const radius = SPACE_REACH * (0.92 + rng() * 0.25);
    return {
      x: Math.sin(angle) * radius,
      z: Math.cos(angle) * radius,
      yaw: angle + Math.PI + (rng() - 0.5) * 0.5,
      width: 50 + rng() * 30,
      height: 130 + rng() * 50,
      light: 0.45 + rng() * 0.35,
    };
  });
  return [...composed, ...far];
}

function veilGeometry(list: readonly Veil[]): BufferGeometry {
  const position = new Float32Array(list.length * 12);
  const at = new Float32Array(list.length * 8);
  const veil = new Float32Array(list.length * 16);
  const centre = new Float32Array(list.length * 12);
  const normal = new Float32Array(list.length * 12);
  const index: number[] = [];
  const rng = createRng(0x1eaf);
  list.forEach((v, i) => {
    // The sheet's normal points along (sin yaw, 0, cos yaw); it runs across that.
    const nx = Math.sin(v.yaw);
    const nz = Math.cos(v.yaw);
    const seed = rng();
    const corners: [across: number, up: number][] = [
      [-0.5, 0],
      [0.5, 0],
      [0.5, 1],
      [-0.5, 1],
    ];
    corners.forEach(([across, up], c) => {
      const k = i * 4 + c;
      position.set([v.x + nz * across * v.width, up * v.height, v.z - nx * across * v.width], k * 3);
      at.set([across * v.width, up * v.height], k * 2);
      veil.set([v.width, v.height, seed, v.light], k * 4);
      centre.set([v.x, 0, v.z], k * 3);
      normal.set([nx, 0, nz], k * 3);
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aAt', new BufferAttribute(at, 2));
  geometry.setAttribute('aVeil', new BufferAttribute(veil, 4));
  geometry.setAttribute('aCentre', new BufferAttribute(centre, 3));
  geometry.setAttribute('aNormal', new BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

const VERTEX = /* glsl */ `
uniform vec2 uVoice;
uniform float uHush;
in vec2 aAt;     // metres across from the veil's middle, metres up
in vec4 aVeil;   // width, height, seed, light
in vec3 aCentre; // its foot
in vec3 aNormal; // the way it faces
out vec2 vAt;
flat out vec4 vVeil;
flat out float vShown;
${COMMON_GLSL}
${AGENT_SHADE_VERTEX}
void main() {
  vAt = aAt;
  vVeil = aVeil;
  vec3 toEye = cameraPosition - aCentre;
  // A sheet seen edge-on is a line: it goes before that. And the camera never stands in one.
  float facing = abs(dot(normalize(vec3(toEye.x, 0.0, toEye.z) + 1e-5), aNormal));
  vShown = smoothstep(0.12, 0.5, facing) * smoothstep(6.0, 18.0, abs(dot(toEye, aNormal)));
  // The host's voice is the space's: when the host speaks the light swells, and in the host's silence it sinks.
  vShown *= (1.0 + 1.5 * voiceAt(uVoice, length(aCentre.xz))) * (1.0 - 0.4 * uHush);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  agentShadeVertex(gl_Position);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uFlux;
uniform float uLight;
uniform sampler2D tNoise;
uniform sampler2D tComb;
in vec2 vAt;
flat in vec4 vVeil;
flat in float vShown;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
${AGENT_SHADE_FRAGMENT}

// One reading of the comb at 'x' metres across the veil: x = its hairs, y = its body without them.
// Two sets of hairs of different width lie over each other, each drifting very slowly along its length.
vec2 comb(float x, float y, float seed) {
  vec4 near = texture(tComb, vec2(x * 0.021 + seed * 7.0, y * 0.0031 - uTime * 0.0024));
  vec4 fine = texture(tComb, vec2(x * 0.064 + seed * 3.0, y * 0.0052 + uTime * 0.0037));
  return vec2(near.r * 1.3 + fine.b * 0.55 * (0.3 + near.g), near.g);
}

void main() {
  float width = vVeil.x;
  float height = vVeil.y;
  float seed = vVeil.z;
  float across = vAt.x / width; // -0.5..0.5
  float up = vAt.y / height;    // 0..1

  // It has no edge anywhere: it thins out to the sides and into the dark above, and stands in mist at its foot.
  float sides = fallOff(0.16, 0.5, abs(across));
  float rise = (0.35 + 0.65 * smoothstep(0.0, 9.0, vAt.y)) * fallOff(0.42, 1.0, up);
  // The light gathers in a few places across it, some metres wide, and pours down unevenly.
  float gather = texture(tNoise, vec2(vAt.x * 0.017 + seed * 21.0, 0.37 + up * 0.04)).b;
  gather = 0.05 + smoothstep(0.40, 0.80, gather);
  float pour = 0.6 + 0.8 * texture(tNoise, vec2(seed * 5.0 + vAt.x * 0.004, vAt.y * 0.0055 + uTime * 0.022)).a;
  float body = sides * rise * gather * pour * vVeil.w * vShown * uLight * (1.0 + 0.5 * uFlux) * agentShade();
  if (body < 0.002) discard;

  // Every hair is white where it is brightest and parts into colour at its sides, as light does through
  // lashes: read three times a few centimetres apart, the cool reading to one side and the warm to the other.
  // Never less than a couple of pixels apart, or a far veil would show no colour at all.
  float part = max(0.045, fwidth(vAt.x) * 2.2);
  vec2 cool = comb(vAt.x - part, vAt.y, seed);
  vec2 core = comb(vAt.x, vAt.y, seed);
  vec2 warm = comb(vAt.x + part, vAt.y, seed);
  // Some veils lean cool and some warm, so the light is not one white throughout.
  float lean = fract(seed * 5.7);
  vec3 light = cool.x * COOL_FRINGE * mix(0.9, 0.45, lean) + core.x * vec3(1.0) + warm.x * WARM_FRINGE * mix(0.25, 0.6, lean);
  // Under the hairs the veil has a soft body, in the shadow's colour: white only where the hairs are.
  light += mix(VIOLET, LILAC, 0.35) * core.y * 0.02;
  fragColor = vec4(light * body * 2.2, 1.0);
}`;

/**
 * The veils: tall sheets of white light standing through the space at many
 * depths, each made of fine streaks that part into blue and lilac at their
 * sides. They are the light the architecture is seen against, and the light
 * its matter lets through (space/light/back-light.ts). Additive, with no
 * depth of their own: whatever stands in front of one hides it.
 *
 * They are fixed in the world, not turned to the camera, so the streaks of a
 * near veil slide across those of a far one as the camera moves.
 */
export class LightVeils {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(shared: SharedUniforms) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uTime: shared.uTime,
        uFlux: shared.uFlux,
        tNoise: shared.tNoise,
        tComb: shared.tComb,
        uVoice: shared.uVoice,
        uHush: shared.uHush,
        uLight: { value: 1 },
      },
      side: DoubleSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      // One pass: both faces give the same light.
      forceSinglePass: true,
    });
    this.object = new Mesh(veilGeometry(veils()), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = -1;
    this.object.name = 'light veils';
  }

  setLight(light: number): void {
    this.object.material.uniforms.uLight!.value = light;
  }
}
