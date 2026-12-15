import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { BLUR, COMPOSITE, VERT } from "./shaders.ts";

/**
 * Remembers the depth texture the scene was just drawn with, and draws nothing. It goes right after the scene's
 * render: the composer ping-pongs its targets, so a later pass can't know which depth was this frame's.
 */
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

export interface FocusPassOptions {
  /** Metres either side of a subject's distance that stay sharp. */
  readonly band?: number;
  /** Metres over which sharp turns to fully blurred, beyond the band. */
  readonly soft?: number;
  /** How far beyond a subject's radius the blur is full, frame heights (more than 0). */
  readonly outer?: number;
}

type Uniform<T> = { value: T };

/**
 * The picture closes in on up to two subjects: it blurs a quarter-size copy of the picture in two widening rounds,
 * then lays the blur in from outside the subjects and darkens the rest. HDR in, HDR out: it goes before the bloom.
 * Its uniforms are set by `makeFocus`.
 */
export class FocusPass extends Pass {
  readonly uniforms: {
    readonly tDiffuse: Uniform<THREE.Texture | null>;
    readonly tLight: Uniform<THREE.Texture>;
    readonly tBlur: Uniform<THREE.Texture>;
    readonly tDepth: Uniform<THREE.Texture | null>;
    /** A subject: where it is on screen (xy, 0–1), its radius there in frame heights (z; 0: none), its distance (w, metres). */
    readonly uA: Uniform<THREE.Vector4>;
    readonly uB: Uniform<THREE.Vector4>;
    readonly uOuter: Uniform<number>;
    /** 0–1: how far in the focus is. */
    readonly uAmount: Uniform<number>;
    /** 0–1 each: how much the rest blurs, how dark it goes, and (1) evenly dark rather than darker at the edges. */
    readonly uBlur: Uniform<number>;
    readonly uDim: Uniform<number>;
    readonly uFlat: Uniform<number>;
    readonly uBand: Uniform<number>;
    readonly uSoft: Uniform<number>;
    readonly uNear: Uniform<number>;
    readonly uFar: Uniform<number>;
    readonly uAspect: Uniform<number>;
  };
  private readonly camera: THREE.PerspectiveCamera;
  private readonly tap: DepthTap;
  private readonly a: THREE.WebGLRenderTarget;
  private readonly b: THREE.WebGLRenderTarget;
  /** The first, light round of blur, kept for the ring just round a subject. */
  private readonly light: THREE.WebGLRenderTarget;
  private readonly blurUniforms: { readonly tDiffuse: Uniform<THREE.Texture | null>; readonly uDir: Uniform<THREE.Vector2> };
  private readonly blur: FullScreenQuad;
  private readonly composite: FullScreenQuad;

  constructor(camera: THREE.PerspectiveCamera, tap: DepthTap, { band = 0.6, soft = 1.2, outer = 0.5 }: FocusPassOptions = {}) {
    super();
    this.camera = camera;
    this.tap = tap;
    const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.a = target();
    this.b = target();
    this.light = target();
    const quad = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) =>
      new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false }));
    this.blurUniforms = { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } };
    this.blur = quad(this.blurUniforms, BLUR);
    this.uniforms = {
      tDiffuse: { value: null },
      tLight: { value: this.light.texture },
      tBlur: { value: this.a.texture },
      tDepth: { value: null },
      uA: { value: new THREE.Vector4() },
      uB: { value: new THREE.Vector4() },
      uOuter: { value: outer },
      uAmount: { value: 0 },
      uBlur: { value: 1 },
      uDim: { value: 0.75 },
      uFlat: { value: 0 },
      uBand: { value: band },
      uSoft: { value: soft },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uAspect: { value: 1 },
    };
    this.composite = quad(this.uniforms, COMPOSITE);
    this.enabled = false;
  }

  override setSize(w: number, h: number): void {
    // a quarter of each side: cheap, and the blur is wide anyway
    const qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    for (const t of [this.a, this.b, this.light]) t.setSize(qw, qh);
    this.uniforms.uAspect.value = w / Math.max(1, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const u = this.uniforms, B = this.blurUniforms;
    if (u.uBlur.value > 0.001) {
      const tw = 1 / this.a.width, th = 1 / this.a.height;
      const run = (from: THREE.Texture, to: THREE.WebGLRenderTarget, x: number, y: number) => {
        B.tDiffuse.value = from;
        B.uDir.value.set(x, y);
        renderer.setRenderTarget(to);
        this.blur.render(renderer);
      };
      run(readBuffer.texture, this.a, 0, 0); // down to a quarter
      run(this.a.texture, this.b, tw, 0); // the light round, kept for the ring just round a subject
      run(this.b.texture, this.light, 0, th);
      run(this.light.texture, this.b, tw * 2.5, 0); // the heavy round, built on it
      run(this.b.texture, this.a, 0, th * 2.5);
    }
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.tap.texture;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  override dispose(): void {
    for (const t of [this.a, this.b, this.light]) t.dispose();
    this.blur.dispose();
    this.composite.dispose();
  }
}
