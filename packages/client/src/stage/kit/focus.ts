import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

/* ------------------------------------------------------------------ *
 * Focus: the picture closes in on one subject. Everything nearer or
 * farther than the subject melts into a heavy blur, the subject stays
 * sharp, and the edges of the frame darken. `amount` fades it in and
 * out (0: the pass is off and costs nothing).
 *
 *   DepthTap   sits right after the scene render and remembers which
 *              depth texture this frame was drawn with (the composer
 *              ping-pongs its targets, so a later pass can't know)
 *   FocusPass  blurs a quarter-size copy of the picture in two widening
 *              rounds (keeping the light first round too), then grows the
 *              blur outward from the subject: sharp on it, light just round
 *              it, heavy towards the frame's edges, and heavier for what is
 *              nearer or farther than the subject. It darkens the edges too
 *
 * HDR in, HDR out: it sits after the sanitize pass and before the bloom.
 * ------------------------------------------------------------------ */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** One direction of a wide Gaussian: 9 taps, `uStep` apart (in texels of the target). */
const BLUR = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
  vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2307692308;
  sum += texture2D(tDiffuse, vUv + o1).rgb * 0.3162162162;
  sum += texture2D(tDiffuse, vUv - o1).rgb * 0.3162162162;
  sum += texture2D(tDiffuse, vUv + o2).rgb * 0.0702702703;
  sum += texture2D(tDiffuse, vUv - o2).rgb * 0.0702702703;
  gl_FragColor = vec4(sum, 1.0);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tDiffuse, tLight, tBlur, tDepth;
uniform float uAmount, uFocus, uBand, uSoft, uVignette, uNear, uFar, uAspect, uInner, uOuter;
uniform vec2 uCenter;
varying vec2 vUv;
float viewDistance(float depth) {
  // perspective depth to distance along the view axis
  return (uNear * uFar) / (uFar - depth * (uFar - uNear));
}
void main() {
  vec3 sharp = texture2D(tDiffuse, vUv).rgb;
  vec3 light = texture2D(tLight, vUv).rgb;
  vec3 heavy = texture2D(tBlur, vUv).rgb;
  float d = viewDistance(texture2D(tDepth, vUv).r);
  // depth: 0 within the subject's band, 1 well in front of it or behind it
  float off = clamp((abs(d - uFocus) - uBand) / uSoft, 0.0, 1.0);
  // screen: 0 on the subject, rising to 1 by the outer radius (in frame heights)
  float r = length((vUv - uCenter) * vec2(uAspect, 1.0));
  float out_ = smoothstep(uInner, uInner + uOuter, r);
  // what sits at the subject's distance still blurs as it gets further out, only less
  float level = out_ * (0.55 + 0.45 * off) * uAmount;
  vec3 c = level < 0.5 ? mix(sharp, light, level * 2.0) : mix(light, heavy, level * 2.0 - 1.0);
  // the edges of the frame go dark, more the further from the middle (a widening oval)
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float edge = smoothstep(0.32, 0.95, length(p));
  c *= 1.0 - uVignette * uAmount * edge;
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;

/** Remembers the depth texture the scene was just drawn with. Draws nothing. */
export class DepthTap extends Pass {
  texture: THREE.DepthTexture | null = null;
  constructor() {
    super();
    this.needsSwap = false;
  }
  override render(_renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    this.texture = read.depthTexture;
  }
}

export interface FocusOptions {
  /** Metres either side of the subject that stay sharp. */
  readonly band?: number;
  /** Metres over which sharp turns to fully blurred, beyond the band. */
  readonly soft?: number;
  /** How dark the corners get at full focus (0–1). */
  readonly vignette?: number;
}

export class FocusPass extends Pass {
  /** 0: off. 1: full focus. The stage eases it. */
  amount = 0;
  /** The subject's distance along the view axis, in metres. */
  focus = 5;
  /** Where the subject is on screen (0–1 each way) and its radius there, in frame heights. */
  readonly center = new THREE.Vector2(0.5, 0.5);
  radius = 0.15;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly tap: DepthTap;
  private readonly a: THREE.WebGLRenderTarget;
  private readonly b: THREE.WebGLRenderTarget;
  /** The first, light round of blur, kept for the ring just round the subject. */
  private readonly light: THREE.WebGLRenderTarget;
  private readonly blur: FullScreenQuad;
  private readonly blurUniforms;
  private readonly composite: FullScreenQuad;
  private readonly uniforms;
  private readonly copy: FullScreenQuad;
  private readonly copyUniforms;

  constructor(camera: THREE.PerspectiveCamera, tap: DepthTap, { band = 0.6, soft = 1.2, vignette = 0.75, outer = 0.55 }: FocusOptions & { readonly outer?: number } = {}) {
    super();
    this.camera = camera;
    this.tap = tap;
    this.a = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.b = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.light = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.copyUniforms = { tDiffuse: { value: null as THREE.Texture | null }, uDir: { value: new THREE.Vector2(0, 0) } };
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.copyUniforms, vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false }));
    this.blurUniforms = { tDiffuse: { value: null as THREE.Texture | null }, uDir: { value: new THREE.Vector2() } };
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.blurUniforms, vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false }));
    this.uniforms = {
      tDiffuse: { value: null as THREE.Texture | null }, tLight: { value: this.light.texture }, tBlur: { value: this.a.texture }, tDepth: { value: null as THREE.Texture | null },
      uCenter: { value: this.center }, uInner: { value: 0.15 }, uOuter: { value: outer },
      uAmount: { value: 0 }, uFocus: { value: 5 }, uBand: { value: band }, uSoft: { value: soft }, uVignette: { value: vignette },
      uNear: { value: camera.near }, uFar: { value: camera.far }, uAspect: { value: 1 },
    };
    this.composite = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false }));
    this.enabled = false;
  }

  override setSize(w: number, h: number): void {
    // a quarter of each side: cheap, and the blur is wide anyway
    const qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    this.a.setSize(qw, qh);
    this.b.setSize(qw, qh);
    this.light.setSize(qw, qh);
    this.uniforms.uAspect.value = w / Math.max(1, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const tw = 1 / this.a.width, th = 1 / this.a.height;
    // down to a quarter, then two rounds of a wide blur, the second twice as wide
    this.copyUniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.a);
    this.copy.render(renderer);
    for (const [round, step] of [1, 2.5].entries()) {
      this.blurUniforms.tDiffuse.value = this.a.texture;
      this.blurUniforms.uDir.value.set(tw * step, 0);
      renderer.setRenderTarget(this.b);
      this.blur.render(renderer);
      this.blurUniforms.tDiffuse.value = this.b.texture;
      this.blurUniforms.uDir.value.set(0, th * step);
      // the first round's result is kept as the light blur; the second builds on it in `a`
      renderer.setRenderTarget(round === 0 ? this.light : this.a);
      this.blur.render(renderer);
      if (round === 0) {
        this.copyUniforms.tDiffuse.value = this.light.texture;
        renderer.setRenderTarget(this.a);
        this.copy.render(renderer);
      }
    }
    const u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.tap.texture;
    u.uAmount.value = this.amount;
    u.uFocus.value = this.focus;
    u.uInner.value = this.radius;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  override dispose(): void {
    this.a.dispose();
    this.b.dispose();
    this.light.dispose();
    this.blur.dispose();
    this.copy.dispose();
    this.composite.dispose();
  }
}
