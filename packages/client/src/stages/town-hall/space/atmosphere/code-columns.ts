import { DoubleSide, GLSL3, Mesh, ShaderMaterial, Vector3 } from 'three';
import { SPACE_HEIGHT, SPACE_REACH } from '../layout.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import { GLYPH_RAIN_GLSL } from '../shaders/glyph-rain.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { createRng, type Rng } from '../../util/rng.ts';
import { shaftFeet } from './light-shafts.ts';
import { STANDING_QUAD_GLSL, standingQuads, type StandingQuad } from './standing-quads.ts';

/** Size of one glyph cell, in metres: a few pixels at most, so the code is a fine grain, not text. */
const CELL = { width: 0.05, height: 0.075 };
/** Half-width of the clear view down the space's long axis: no free column stands in it near the ring. */
const CLEAR_AXIS = 11;
const PER_STATE = 150;

type Spot = [x: number, z: number];

function column(rng: Rng, [x, z]: Spot, group: number): StandingQuad {
  const strands = 1 + Math.floor(rng() * rng() * 5);
  return { x, y: 0, z, width: strands * CELL.width, height: 20 + rng() * rng() * SPACE_HEIGHT, seed: rng(), group };
}

/** True where a free column would stand between the camera and the ring's surroundings. */
function inClearView([x, z]: Spot): boolean {
  return Math.abs(x) < CLEAR_AXIS && z > -55;
}

function scattered(rng: Rng, spot: () => Spot, count: number, group: number): StandingQuad[] {
  const quads: StandingQuad[] = [];
  while (quads.length < count) {
    const at = spot();
    if (!inClearView(at)) quads.push(column(rng, at, group));
  }
  return quads;
}

/**
 * Where the code stands. Some of it lives inside the shafts of light, in
 * every state. The rest belongs to one state each and comes and goes with it:
 * A's hangs in loose curtains among the arches, B's runs in files down the
 * side aisles, C's gathers in a few dense knots.
 */
function layout(): StandingQuad[] {
  const rng = createRng(0xc0de);
  const inShafts = shaftFeet().flatMap(([x, z]) =>
    Array.from({ length: 4 }, () => column(rng, [x + (rng() - 0.5) * 1.1, z + (rng() - 0.5) * 1.1], -1)),
  );
  const curtains = scattered(
    rng,
    () => {
      const angle = rng() * Math.PI * 2;
      const radius = 16 + Math.sqrt(rng()) * (SPACE_REACH - 16);
      // Columns bunch along a few arcs, leaving dark between them.
      const bunch = Math.round(angle * 2.2) / 2.2 + (rng() - 0.5) * 0.22;
      return [Math.sin(bunch) * radius, Math.cos(bunch) * radius];
    },
    PER_STATE,
    0,
  );
  const files = scattered(rng, () => [(rng() < 0.5 ? -1 : 1) * (13.2 + 8.2 * Math.floor(rng() * 2) + (rng() - 0.5) * 1.6), -100 + rng() * 150], PER_STATE, 1);
  const knots = Array.from({ length: 7 }, (): Spot => {
    const angle = rng() * Math.PI * 2;
    const radius = 22 + rng() * 55;
    return [Math.sin(angle) * radius, Math.cos(angle) * radius];
  });
  const knotted = scattered(
    rng,
    () => {
      const [x, z] = knots[Math.floor(rng() * knots.length)]!;
      return [x + (rng() - 0.5) * 9, z + (rng() - 0.5) * 9];
    },
    PER_STATE,
    2,
  );
  return [...inShafts, ...curtains, ...files, ...knotted];
}

const VERTEX = /* glsl */ `
uniform float uHazeDensity;
uniform vec3 uPresence; // of states A, B, C
uniform vec2 uVoice;
uniform float uHush;
${STANDING_QUAD_GLSL}
${COMMON_GLSL}
out vec2 vCells;
out float vUp;
flat out float vSeed;
flat out float vThin;
void main() {
  vec3 world = standingQuad();
  vCells = vec2((position.x + 0.5) * aSize.x / ${CELL.width}, world.y / ${CELL.height});
  vUp = position.y;
  vSeed = aSeed;
  // Thinned by the haze far away, and gone before a column could fill the lens.
  float d = distance(cameraPosition.xz, aFoot.xz);
  vThin = exp(-d * uHazeDensity) * smoothstep(4.0, 11.0, d);
  // A column of one state is there as far as that state is; code in a shaft of light always is.
  float present = aGroup < -0.5 ? 1.0 : aGroup < 0.5 ? uPresence.x : aGroup < 1.5 ? uPresence.y : uPresence.z;
  vThin *= 0.06 + 0.94 * present;
  vThin *= (1.0 + 3.2 * voiceAt(uVoice, length(aFoot.xz))) * (1.0 - 0.5 * uHush);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uFlux;
uniform float uLight;
uniform sampler2D tGlyphs;
in vec2 vCells;
in float vUp;
flat in float vSeed;
flat in float vThin;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
${GLYPH_RAIN_GLSL}
void main() {
  vec2 rain = glyphRain(vCells, vSeed, uTime, 0.8);
  // A column stands on the floor and loses itself in the dark above.
  float ends = smoothstep(0.0, 0.01, vUp) * fallOff(0.3, 1.0, vUp);
  float light = rain.x * ends * vThin * (1.0 + 0.8 * uFlux);
  vec3 color = mix(VIOLET * 1.6, PALE * 2.6, rain.y * 0.8);
  // Coverage follows brightness, so a dim glyph is thin rather than a dark mark on the light behind it.
  float alpha = clamp(light * 7.0, 0.0, 1.0);
  if (alpha < 0.03) discard;
  fragColor = vec4(color * uLight, alpha);
}`;

/**
 * CODE: fine streaks of glyphs standing in the space, thin as threads: what
 * the space is made of before it is made of anything. Drawn opaque
 * with alpha-to-coverage, so each stroke writes depth and the depth of field
 * treats a column at its own distance.
 */
export class CodeColumns {
  readonly object: Mesh;
  private readonly material: ShaderMaterial;

  constructor(shared: SharedUniforms) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uTime: shared.uTime,
        uFlux: shared.uFlux,
        uHazeDensity: shared.uHazeDensity,
        tGlyphs: shared.tGlyphs,
        uVoice: shared.uVoice,
        uHush: shared.uHush,
        uLight: { value: 1 },
        uPresence: { value: new Vector3(1, 0, 0) },
      },
      side: DoubleSide,
      alphaToCoverage: true,
    });
    this.object = new Mesh(standingQuads(layout()), this.material);
    this.object.frustumCulled = false;
    this.object.name = 'code columns';
  }

  setLight(light: number): void {
    this.material.uniforms.uLight!.value = light;
  }

  /** How far each state is there (0..1): its own columns stand with it. */
  setPresence(a: number, b: number, c: number): void {
    (this.material.uniforms.uPresence!.value as Vector3).set(a, b, c);
  }
}
