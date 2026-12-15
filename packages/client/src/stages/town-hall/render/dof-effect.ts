import { BlendFunction, Effect, EffectAttribute, KawaseBlurPass, KernelSize } from 'postprocessing';
import {
  HalfFloatType,
  Uniform,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type TextureDataType,
  type WebGLRenderer,
} from 'three';

const fragment = /* glsl */ `
uniform sampler2D tBlur;
uniform float uFocus;     // view depth that is in focus
uniform float uSharp;     // depth either side of it that stays sharp
uniform float uStrength;  // 0..1
uniform float uSpread;    // reach of the foreground bleed, in pixels

float blurAmount(float z) {
  return smoothstep(uSharp, uSharp * 3.5 + 0.01, abs(z - uFocus)) * uStrength;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float z = -getViewZ(depth);
  // A blurred foreground spreads over its own edges: look for the nearest surface around.
  vec2 o = texelSize * uSpread;
  float zn = z;
  zn = min(zn, -getViewZ(readDepth(uv + vec2(o.x, 0.0))));
  zn = min(zn, -getViewZ(readDepth(uv - vec2(o.x, 0.0))));
  zn = min(zn, -getViewZ(readDepth(uv + vec2(0.0, o.y))));
  zn = min(zn, -getViewZ(readDepth(uv - vec2(0.0, o.y))));
  // Empty background (sky through the vault, window openings) blurs like the farthest stone.
  // Leaving it sharp while the stone around it blurred dragged its darkness into
  // the stone as dark blobs.
  float c = blurAmount(depth >= 0.99999 ? cameraFar : z);
  if (zn < uFocus) c = max(c, blurAmount(zn));

  outputColor = vec4(mix(inputColor.rgb, texture2D(tBlur, uv).rgb, c), inputColor.a);
}
`;

/**
 * Gentle depth of field: each pixel fades toward one soft blur by its own
 * depth (pmndrs' bokeh blurs the CoC map first, which turns thin glyph strokes
 * against a far background into mush). Empty background counts as far.
 * Focus follows a world point (the orbit target).
 */
export class DofEffect extends Effect {
  target: Vector3 | null = null;
  private readonly blurPass = new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 });
  private readonly blurTarget = new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
  private readonly tmp = new Vector3();
  private readonly camera: PerspectiveCamera;

  constructor(camera: PerspectiveCamera) {
    super('DofEffect', fragment, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['tBlur', new Uniform(null)],
        ['uFocus', new Uniform(15)],
        ['uSharp', new Uniform(4)],
        ['uStrength', new Uniform(1)],
        ['uSpread', new Uniform(6)],
      ]),
    });
    this.camera = camera;
    this.uniforms.get('tBlur')!.value = this.blurTarget.texture;
  }

  set sharp(v: number) {
    this.uniforms.get('uSharp')!.value = v;
  }

  set strength(v: number) {
    this.uniforms.get('uStrength')!.value = v;
  }

  /**
   * Hand the composer's buffer type (half float) to the blur. Left alone, its
   * internal targets are 8-bit, and dark linear colours get crushed into a few
   * flat steps: the "harsh dark blobs" on the walls.
   */
  override initialize(renderer: WebGLRenderer, alpha: boolean, frameBufferType: number): void {
    super.initialize(renderer, alpha, frameBufferType);
    this.blurPass.initialize(renderer, alpha, frameBufferType as TextureDataType);
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    if (this.target) {
      const z = -this.tmp.copy(this.target).applyMatrix4(this.camera.matrixWorldInverse).z;
      this.uniforms.get('uFocus')!.value = z;
    }
    this.blurPass.render(renderer, inputBuffer, this.blurTarget);
  }

  override setSize(width: number, height: number): void {
    this.blurPass.setSize(width, height);
    this.blurTarget.setSize(Math.max(1, Math.round(width * 0.5)), Math.max(1, Math.round(height * 0.5)));
  }

  override dispose(): void {
    super.dispose();
    this.blurTarget.dispose();
  }
}
