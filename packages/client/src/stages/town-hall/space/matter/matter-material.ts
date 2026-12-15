import { DoubleSide, GLSL3, ShaderMaterial, type IUniform } from 'three';
import { RING_RADIUS } from '../layout.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import { GLYPH_RAIN_GLSL } from '../shaders/glyph-rain.glsl.ts';
import { HAZE_GLSL } from '../shaders/haze.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';
import { MATERIALISE_GLSL, PHASES_GLSL, TEAR_GLSL } from './materialise.glsl.ts';
import { SOLID_GLSL } from './solid.glsl.ts';
import { TRANSMISSION_GLSL } from './transmission.glsl.ts';

/** What one state of the space sets on its own matter. */
export interface MatterUniforms {
  /** 0 = this state is absent, 1 = fully material. */
  uPresence: IUniform<number>;
  /** 0..1: how often its pieces slip back toward code while it is at rest. */
  uUnrest: IUniform<number>;
  /** 0..1: the light of the matter itself (the fade from darkness). */
  uLight: IUniform<number>;
}

export function createMatterUniforms(): MatterUniforms {
  return { uPresence: { value: 0 }, uUnrest: { value: 0.5 }, uLight: { value: 1 } };
}

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uGlitch;
in float aSeed;
in float aKind;
in vec2 aFace;
flat out vec2 vFace;
centroid out vec3 vWorld;
centroid out vec3 vNormal;
centroid out vec2 vUv;
flat out float vSeed;
flat out float vKind;
${COMMON_GLSL}
${TEAR_GLSL}
void main() {
  vec3 p = tear(position, aSeed);
  vWorld = p;
  vNormal = normal;
  vUv = uv;
  vSeed = aSeed;
  vKind = aKind;
  vFace = aFace;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGlitch;
uniform float uPresence;
uniform float uUnrest;
uniform float uLight;
uniform vec3 uHazeColor;
uniform float uHazeDensity;
uniform sampler2D tNoise;
uniform sampler2D tGlyphs;
centroid in vec3 vWorld;
centroid in vec3 vNormal;
centroid in vec2 vUv;
flat in float vSeed;
flat in float vKind;
flat in vec2 vFace;
layout(location = 0) out highp vec4 fragColor;

${COMMON_GLSL}
${GLYPH_RAIN_GLSL}
${HAZE_GLSL}
${MATERIALISE_GLSL}
${PHASES_GLSL}
${TRANSMISSION_GLSL}
${SOLID_GLSL}

// Size of a glyph cell on a surface, and of the wireframe's cells and of the tiles matter arrives in (metres).
const vec2 GLYPH_CELL = vec2(0.06, 0.09);
const float WIRE_CELL = 2.4;
const float TILE = 1.2;

// The intermediate state's wireframe: a grid, with a diagonal through some cells.
float wireframe(vec2 uv) {
  vec2 g = uv / WIRE_CELL;
  vec2 px = max(fwidth(uv), vec2(1e-4));
  vec2 toLine = (0.5 - abs(fract(g) - 0.5)) * WIRE_CELL;
  float grid = max(fallOff(0.0, px.x * 1.4, toLine.x), fallOff(0.0, px.y * 1.4, toLine.y));
  vec2 id = floor(g);
  vec2 c = fract(g);
  float flip = step(0.5, hash21(id + 3.0));
  float toDiagonal = abs(mix(c.x - c.y, c.x + c.y - 1.0, flip)) * WIRE_CELL * 0.7071;
  float diagonal = fallOff(0.0, max(px.x, px.y) * 1.4, toDiagonal) * step(hash21(id + 11.0), 0.55);
  // Far away the cells shrink under a pixel: let the grid fade into an even sheen instead of shimmering.
  float fine = fallOff(0.18, 0.5, max(px.x, px.y) / WIRE_CELL);
  return mix(0.22, max(grid, diagonal * 0.7), fine);
}

void main() {
  if (vWorld.y < 0.0) discard; // nothing exists under the floor (and nothing may show in its reflection)
  float m = materialise(vWorld, vSeed);
  if (m <= 0.002) discard;
  vec3 phase = phases(m);

  vec3 toEye = cameraPosition - vWorld;
  vec3 V = normalize(toEye);
  vec3 N = normalize(vNormal);
  if (dot(N, V) < 0.0) N = -N;
  float facing = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = (1.0 - facing) * (1.0 - facing);
  fresnel *= fresnel;

  // Matter arrives tile by tile, and a tile just computed is still hot.
  float tileOrder = hash21(floor(vUv / TILE) + vSeed * 57.0);
  float solid = step(tileOrder, phase.z * 1.001);
  float fresh = solid * fallOff(0.0, 0.14, phase.z - tileOrder) * fallOff(0.82, 1.0, phase.z);

  // Each phase is only worked out where it shows: mid-transition many half-made layers overlap.
  vec3 codeColor = vec3(0.0);
  float codeAlpha = 0.0;
  if (phase.x > 0.004) {
    vec2 rain = glyphRain(vUv / GLYPH_CELL, vSeed, uTime, 0.6);
    codeColor = mix(VIOLET * 1.5, PALE * 3.0, rain.y);
    codeAlpha = clamp(rain.x * 2.4, 0.0, 1.0) * phase.x;
  }
  vec3 wireColor = mix(LILAC, PALE, 0.45) * 1.2;
  float wireAlpha = phase.y > 0.004 ? wireframe(vUv) * phase.y : 0.0;
  // Between the lines the surface is a film of violet light, brighter at a glancing angle.
  vec3 filmColor = mix(VIOLET, iridescence(fresnel * 0.6 + vSeed), 0.35) * (0.25 + 1.2 * fresnel);
  float filmAlpha = phase.y * (0.035 + 0.20 * fresnel);

  vec3 color;
  float alpha;
  if (solid > 0.5) {
    vec4 haze = hazeAt(vWorld, cameraPosition);
    color = shadeSolid(N, V, fresnel, facing);
    if (vKind < 1.5) {
      // Its edges catch the light, where the face's size is known.
      vec2 inFace = min(vUv, vFace - vUv);
      // (Racks are trimmed in dark metal: theirs is fainter.)
      if (vFace.x > 0.0) color += bevelLight(max(min(inFace.x, inFace.y), 0.0), fresnel) * (vKind > 0.5 ? 0.25 : 1.0);
      // Code still runs in the stone: bands of fine streaks on its faces.
      float band = step(0.78, hash11(floor(vUv.x / (GLYPH_CELL.x * 14.0)) + vSeed * 77.0));
      if (band > 0.5 && vKind < 0.5) {
        vec2 residue = glyphRain(vUv / GLYPH_CELL, vSeed + 0.5, uTime, 0.5);
        color += mix(VIOLET * 1.4, PALE * 2.0, residue.y) * residue.x * 1.8;
      }
    }
    color = color * (1.0 - haze.a) + haze.rgb * haze.a;
    // A tile just computed still shows its outline.
    vec2 inTile = fract(vUv / TILE);
    float outline = fallOff(0.0, 0.05, min(min(inTile.x, 1.0 - inTile.x), min(inTile.y, 1.0 - inTile.y)));
    color += LILAC * fresh * (0.12 + 1.2 * outline) + wireColor * wireAlpha * 0.4 + codeColor * codeAlpha * 0.6;
    alpha = 1.0;
  } else {
    float sum = filmAlpha + wireAlpha + codeAlpha;
    alpha = clamp(max(max(filmAlpha, wireAlpha), codeAlpha), 0.0, 1.0);
    color = (filmColor * filmAlpha + wireColor * wireAlpha + codeColor * codeAlpha) / max(sum, 1e-3);
    // Light that is not yet matter thins out into the distance.
    color *= exp(-length(toEye) * uHazeDensity * 3.0);
    // Alpha-to-coverage has five levels: a little ordered noise hides the steps.
    alpha = clamp(alpha + (hash21(gl_FragCoord.xy) - 0.5) * 0.2 * step(0.02, alpha), 0.0, 1.0);
    if (alpha < 0.05) discard;
  }
  fragColor = vec4(max(color, 0.0) * uLight, alpha);
}`;

/**
 * The one material all architecture is drawn with. A surface is code, then a
 * wireframe, then solid iridescent matter, by how far it has been computed
 * (materialise.glsl). Opaque with alpha-to-coverage: no sorting, and it writes
 * depth, so the depth of field and the reflection see it properly.
 */
export function createMatterMaterial(shared: SharedUniforms, own: MatterUniforms): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uTime: shared.uTime,
      uGlitch: shared.uGlitch,
      uHazeColor: shared.uHazeColor,
      uHazeDensity: shared.uHazeDensity,
      tNoise: shared.tNoise,
      tGlyphs: shared.tGlyphs,
      tBack: shared.tBack,
      uBack: shared.uBack,
      uTransmit: shared.uTransmit,
      uRingRadius: { value: RING_RADIUS },
      ...own,
    },
    side: DoubleSide,
    alphaToCoverage: true,
    // Faces sit a hair behind their own edge lines.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}
