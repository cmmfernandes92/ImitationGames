import { AdditiveBlending, DoubleSide, GLSL3, Group, Mesh, ShaderMaterial } from 'three';
import { SPACE_HEIGHT, SPACE_REACH } from '../layout.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { createRng } from '../../util/rng.ts';
import { STANDING_QUAD_GLSL, standingQuads, type StandingQuad } from './standing-quads.ts';

const COUNT = 34;
/** Width of the strip a shaft is drawn in: the filament is a sliver of it, the rest is its glow. */
const WIDTH = 5;

function scatter(): StandingQuad[] {
  const rng = createRng(0x5aef);
  const quads: StandingQuad[] = [];
  while (quads.length < COUNT) {
    const angle = rng() * Math.PI * 2;
    const radius = 15 + rng() * (SPACE_REACH - 15);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // None on the long axis near the ring: the view over the ring stays open.
    if (Math.abs(x) < 9 && z > -50) continue;
    quads.push({ x, y: 0, z, width: WIDTH, height: SPACE_HEIGHT * (0.8 + rng() * 0.8), seed: rng() });
  }
  return quads;
}

/** Where the shafts stand, for whatever wants to stand in their light (the code does). */
export function shaftFeet(): [x: number, z: number][] {
  return scatter().map((quad) => [quad.x, quad.z]);
}

const VERTEX = /* glsl */ `
uniform float uHazeDensity;
uniform vec2 uVoice;
uniform float uHush;
${STANDING_QUAD_GLSL}
${COMMON_GLSL}
out vec2 vAcross; // x: metres from the filament, y: 0 at the floor to 1 at the top
out float vHeight;
flat out float vSeed;
flat out float vThin;
void main() {
  vec3 world = standingQuad();
  vAcross = vec2(position.x * aSize.x, position.y);
  vHeight = world.y;
  vSeed = aSeed;
  float d = distance(cameraPosition.xz, aFoot.xz);
  vThin = exp(-d * uHazeDensity * 0.5) * smoothstep(4.0, 10.0, d);
  // The host's voice is the space's: when the host speaks the shafts flare, and in the host's silence they sink.
  vThin *= (1.0 + 2.6 * voiceAt(uVoice, length(aFoot.xz))) * (1.0 - 0.45 * uHush);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

/** Shared by both draws: how bright the shaft is at this height, and its colour. */
const SHAFT_GLSL = /* glsl */ `
uniform float uTime;
uniform float uFlux;
uniform float uLight;
uniform sampler2D tNoise;
in vec2 vAcross;
in float vHeight;
flat in float vSeed;
flat in float vThin;
uniform float uHush;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}

// Light pours down the shaft unevenly and never switches off.
float pour() {
  float flow = texture(tNoise, vec2(vSeed * 7.0, vHeight * 0.012 + uTime * (0.02 + 0.03 * vSeed))).r;
  float breath = 0.75 + 0.25 * (1.0 - uHush) * sin(uTime * (0.2 + 0.3 * vSeed) + vSeed * 40.0);
  float ends = fallOff(0.35, 1.0, vAcross.y);
  return (0.22 + 1.6 * flow * flow) * mix(0.2, 1.0, hash11(vSeed * 91.0) * hash11(vSeed * 91.0)) * breath * ends * vThin * (1.0 + 0.6 * uFlux) * uLight;
}

vec3 shaftColor() {
  // White light: some shafts a breath cooler. Never lilac: that is the colour of the shadows.
  return mix(PALE, vec3(0.78, 0.86, 1.0), step(0.62, vSeed));
}
`;

/** The filament: a hairline several times brighter than white. Writes depth along itself only. */
const FILAMENT_FRAGMENT = /* glsl */ `
${SHAFT_GLSL}
void main() {
  float px = max(fwidth(vAcross.x), 1e-4);
  float line = fallOff(px * 0.6, px * 1.6, abs(vAcross.x));
  float light = pour();
  // Coverage follows brightness: a faint shaft is a thin line, never a dark one against the haze.
  float alpha = line * clamp(light * 1.6, 0.0, 1.0);
  if (alpha < 0.04) discard;
  fragColor = vec4(shaftColor() * 3.6 * max(light, 0.6), alpha);
}`;

/** The glow in the haze around the filament, and the pool where it meets the floor. */
const GLOW_FRAGMENT = /* glsl */ `
${SHAFT_GLSL}
void main() {
  float x = abs(vAcross.x);
  float glow = 0.26 * gauss(x / 0.16) + 0.09 * gauss(x / 0.7) + 0.03 * gauss(x / 1.9);
  float foot = 0.3 * gauss(x / 0.6) * exp(-vHeight * 0.7);
  fragColor = vec4(shaftColor() * (glow + foot) * pour(), 1.0);
}`;

/**
 * Vertical shafts of light, from the dark above down to the floor. Each is a
 * hairline filament (opaque, alpha-to-coverage, so it has a depth) and a soft
 * additive glow around it that writes none.
 */
export class LightShafts {
  readonly object = new Group();
  /** The shafts' glow alone, without the filaments: the part of them that is light with no body. */
  readonly glow: Mesh;
  private readonly materials: ShaderMaterial[];

  constructor(shared: SharedUniforms) {
    const geometry = standingQuads(scatter());
    const uniforms = {
      uTime: shared.uTime,
      uFlux: shared.uFlux,
      uHazeDensity: shared.uHazeDensity,
      tNoise: shared.tNoise,
      uVoice: shared.uVoice,
      uHush: shared.uHush,
      uLight: { value: 1 },
    };
    const filament = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FILAMENT_FRAGMENT,
      uniforms,
      side: DoubleSide,
      alphaToCoverage: true,
    });
    const glow = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      uniforms,
      side: DoubleSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.materials = [filament, glow];
    const meshes = this.materials.map((material) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    });
    this.glow = meshes[1]!;
    this.object.name = 'light shafts';
  }

  setLight(light: number): void {
    // Both materials share one uniforms object.
    this.materials[0]!.uniforms.uLight!.value = light;
  }
}
