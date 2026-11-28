import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

/* ------------------------------------------------------------------ *
 * The guard before the bloom.
 *
 * One pixel that is not a number, or is infinitely bright, is nothing
 * on its own; but a blur spreads it over everything it touches, and the
 * bloom is five blurs. So such a pixel becomes a black or white block,
 * for as long as the pixel lasts (often one frame: a spark on the edge
 * of a thin triangle). This pass puts out what it is given, with every
 * such pixel made black and every colour held to a sane brightness.
 * ------------------------------------------------------------------ */

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uMax;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // both tests: a compiler may drop one of them as "always false"
  bool bad = any(isnan(c)) || any(isinf(c)) || !(c.r + c.g + c.b < 1e30);
  c = bad ? vec3(0.0) : c;
  gl_FragColor = vec4(min(max(c, vec3(0.0)), vec3(uMax)), 1.0);
}`;

export class SanitizePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly uniforms;

  /** `max`: the brightest a colour may be, in linear light (the brightest lamp is well under it). */
  constructor({ max = 64 }: { max?: number } = {}) {
    super();
    this.uniforms = { tDiffuse: { value: null as THREE.Texture | null }, uMax: { value: max } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
  }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  override dispose(): void { this.quad.dispose(); }
}
