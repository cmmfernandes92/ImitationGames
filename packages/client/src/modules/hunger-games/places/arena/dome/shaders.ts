import type * as THREE from "three";

const CELL_GLSL = /* glsl */ `
uniform sampler2D tCells;
vec4 cellState(float i) { return texelFetch(tCells, ivec2(int(i + 0.5), 0), 0); }`;

const UNEVEN_GLSL = /* glsl */ `
float domeHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float domeNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(domeHash(i), domeHash(i + vec3(1, 0, 0)), f.x), mix(domeHash(i + vec3(0, 1, 0)), domeHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(domeHash(i + vec3(0, 0, 1)), domeHash(i + vec3(1, 0, 1)), f.x), mix(domeHash(i + vec3(0, 1, 1)), domeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float domeUneven(vec3 p) { return smoothstep(0.3, 0.72, domeNoise(p * 2.6 + 2.0) * 0.65 + domeNoise(p * 6.0 - 1.7) * 0.35); }`;

const AWAY = "vec4(2.0, 2.0, 2.0, 1.0)";

/** Vertex shader for the dome's view-aligned glowing lattice edge ribbons. */
export const LINE_VERT = /* glsl */ `
attribute vec3 aA, aB;
attribute vec2 aCells;
uniform float uHalo, uInside;
varying float vAcross, vLit, vFlash, vTurned;
varying vec3 vUnit;
${CELL_GLSL}
void main() {
  vUnit = mix(aA, aB, position.x);
  vec4 s = max(cellState(aCells.x), cellState(aCells.y));
  vLit = s.x; vFlash = s.y; vAcross = position.y;
  vec3 mid = (modelMatrix * vec4((aA + aB) * 0.5, 1.0)).xyz, outward = mat3(modelMatrix) * (aA + aB);
  if (s.x < 0.002 || (uInside > 0.5 && dot(mid - cameraPosition, outward) < 0.0)) { gl_Position = ${AWAY}; return; }
  vec4 va = modelViewMatrix * vec4(aA, 1.0), vb = modelViewMatrix * vec4(aB, 1.0);
  vec3 at = mix(va.xyz, vb.xyz, position.x);
  vTurned = 1.0 - abs(dot(normalize(mat3(modelViewMatrix) * vUnit), normalize(at)));
  // a ribbon along the edge, turned to face the eye
  vec3 side = cross(vb.xyz - va.xyz, at);
  float l = length(side);
  side = l > 1e-9 ? side / l : vec3(1.0, 0.0, 0.0);
  gl_Position = projectionMatrix * vec4(at + side * position.y * uHalo, 1.0);
}`;

/** Fragment shader for the dome's glowing lattice edge ribbons. */
export const LINE_FRAG = /* glsl */ `
uniform vec3 uColor, uFlashColor;
uniform float uCore, uHalo, uGain, uGlow, uFlash, uStrength;
uniform vec2 uUneven;
varying float vAcross, vLit, vFlash, vTurned;
varying vec3 vUnit;
${UNEVEN_GLSL}
void main() {
  float d = abs(vAcross) * uHalo;                 // metres from the middle of the line
  float px = fwidth(vAcross) * uHalo;             // a pixel here, in metres
  float core = max(uCore, px * 0.7);              // never thinner than the screen can draw: wider and dimmer instead
  float k = d / core;
  float line = exp(-k * k) * (uCore / core);
  float h = d / (uHalo * 0.42);
  float halo = exp(-h * h) * uGlow;
  float edge = 1.0 - smoothstep(0.7, 1.0, abs(vAcross));
  vec3 col = uColor * vLit + uFlashColor * (vFlash * uFlash);
  float turned = clamp(vTurned, 0.0, 1.0);
  float uneven = mix(uUneven.x, uUneven.y, domeUneven(normalize(vUnit))) * (0.7 + 0.7 * turned * turned);
  col *= sqrt(uStrength) * uneven;
  gl_FragColor = vec4(min(col * uGain * (line + halo) * edge, vec3(30.0)), 1.0);
}`;

/** Patches the dome pane physical material to read per-cell state and apply edge-lit shimmer. */
export function applyDomePaneShader(
  paneMat: THREE.MeshPhysicalMaterial,
  shared: Record<string, THREE.IUniform>,
  paneUniforms: Record<string, THREE.IUniform>,
): void {
  paneMat.customProgramCacheKey = () => "arena-dome-panes";
  paneMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, paneUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float aCell, aWithin;\nvarying vec2 vCell;\nvarying vec3 vUnit;\nvarying float vWithin;\n${CELL_GLSL}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCell = cellState(aCell).xy;\nvUnit = position;\nvWithin = aWithin;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vCell;\nvarying vec3 vUnit;\nvarying float vWithin;\nuniform vec3 uTint;\nuniform float uClear, uEdge, uSoft, uTurned, uPaneFlash, uStrength;\n${UNEVEN_GLSL}`)
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);")
      .replace("#include <opaque_fragment>", /* glsl */ `
        float turned = clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
        float inner = exp(-clamp(vWithin, 0.0, 1.0) * uSoft);
        float body = uStrength * (uClear + uEdge * inner * (0.35 + 0.65 * domeUneven(normalize(vUnit))) + uTurned * turned * turned * turned * (0.25 + inner));
        outgoingLight = min((outgoingLight + uTint * body) * vCell.x + uTint * (vCell.y * uPaneFlash * inner), vec3(30.0));
        #include <opaque_fragment>`);
  };
}
