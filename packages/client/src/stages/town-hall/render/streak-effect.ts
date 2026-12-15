import { BlendFunction, Effect, ShaderPass } from 'postprocessing';
import { Color, HalfFloatType, NoBlending, ShaderMaterial, Uniform, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';

/** Knobs of the streak pass. Plain data for the debug panel. */
export interface StreakParams {
  enabled: boolean;
  intensity: number;
  /** Only light brighter than this streaks (HDR: 1 is white). */
  threshold: number;
  /** 0..1: how far the light is drawn out. */
  length: number;
}

export const DEFAULT_STREAK: StreakParams = { enabled: true, intensity: 0.4, threshold: 1.3, length: 0.8 };

const LEVELS = 6;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`;

/** Keep only the light above the threshold. */
const PREFILTER = /* glsl */ `
  uniform sampler2D inputBuffer;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 c = min(texture2D(inputBuffer, vUv).rgb, vec3(24.0));
    float peak = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * max(peak - uThreshold, 0.0) / max(peak, 1e-4), 1.0);
  }`;

/** Halve the height: a 1-3-3-1 filter from two bilinear taps. The width is left alone. */
const DOWN = /* glsl */ `
  uniform sampler2D inputBuffer;
  uniform float uTexel; // height of one source texel
  varying vec2 vUv;
  void main() {
    vec2 o = vec2(0.0, 0.75 * uTexel);
    gl_FragColor = 0.5 * (texture2D(inputBuffer, vUv + o) + texture2D(inputBuffer, vUv - o));
  }`;

/** Walk back up: each level keeps a share of its own light and takes the rest from the longer, coarser one. */
const UP = /* glsl */ `
  uniform sampler2D inputBuffer; // the coarser result
  uniform sampler2D tLevel;
  uniform float uTexel;          // height of one coarser texel
  uniform float uLength;
  uniform vec3 uPart; // what each longer level keeps of the light's colours
  varying vec2 vUv;
  void main() {
    vec2 o = vec2(0.0, uTexel);
    vec4 coarse = 0.5 * texture2D(inputBuffer, vUv) + 0.25 * (texture2D(inputBuffer, vUv + o) + texture2D(inputBuffer, vUv - o));
    // Each longer level loses a little red and green: a streak is white at its source and parts
    // toward blue and violet along its length, as light does through lashes or a grating.
    coarse.rgb *= uPart;
    gl_FragColor = mix(texture2D(tLevel, vUv), coarse, uLength);
  }`;

const COMPOSITE = /* glsl */ `
  uniform sampler2D tStreak;
  uniform float uIntensity;
  uniform vec3 uTint;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    outputColor = vec4(inputColor.rgb + texture2D(tStreak, uv).rgb * uTint * uIntensity, inputColor.a);
  }`;

function material(fragmentShader: string, uniforms: Record<string, Uniform>): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });
}

/**
 * Vertical light streaks: the brightest light in the frame is drawn out
 * upward and downward, the way it smears in the reference frames (under the
 * halo, along the column, at hot spots on the channels). It is the vertical
 * cousin of an anamorphic lens streak, built the same way: threshold the
 * frame, halve its height several times, then walk back up adding the levels.
 * Only the height shrinks, so streaks stay as narrow as their source.
 * Cheap: every buffer is half width, and the tallest is half height.
 */
export class StreakEffect extends Effect {
  private readonly prefilterUniforms = { inputBuffer: new Uniform(null), uThreshold: new Uniform(1) };
  private readonly downUniforms = { inputBuffer: new Uniform(null), uTexel: new Uniform(0) };
  private readonly upUniforms = {
    inputBuffer: new Uniform(null),
    tLevel: new Uniform<Texture | null>(null),
    uTexel: new Uniform(0),
    uLength: new Uniform(0.8),
    uPart: new Uniform(new Color(0.80, 0.84, 1.0)),
  };
  private readonly prefilter = new ShaderPass(material(PREFILTER, this.prefilterUniforms));
  private readonly down = new ShaderPass(material(DOWN, this.downUniforms));
  private readonly up = new ShaderPass(material(UP, this.upUniforms));
  private readonly downTargets: WebGLRenderTarget[] = [];
  private readonly upTargets: WebGLRenderTarget[] = [];

  constructor() {
    super('StreakEffect', COMPOSITE, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['tStreak', new Uniform(null)],
        ['uIntensity', new Uniform(0)],
        ['uTint', new Uniform(new Color(0.95, 0.95, 1.0))],
      ]),
    });
    for (let i = 0; i < LEVELS; i++) {
      this.downTargets.push(new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType }));
      this.upTargets.push(new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType }));
    }
    // Level 0 is the thresholded frame itself. The streak starts one level up, so the result is only the drawn-out light.
    this.uniforms.get('tStreak')!.value = this.upTargets[1]!.texture;
  }

  apply(p: StreakParams): void {
    this.uniforms.get('uIntensity')!.value = p.enabled ? p.intensity : 0;
    this.prefilterUniforms.uThreshold.value = p.threshold;
    this.upUniforms.uLength.value = p.length;
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    if (this.uniforms.get('uIntensity')!.value <= 0) return;
    const down = this.downTargets;
    const up = this.upTargets;
    this.prefilter.render(renderer, inputBuffer, down[0]!);
    const texel = this.downUniforms.uTexel;
    for (let i = 1; i < LEVELS; i++) {
      texel.value = 1 / down[i - 1]!.height;
      this.down.render(renderer, down[i - 1]!, down[i]!);
    }
    const u = this.upUniforms;
    let coarse = down[LEVELS - 1]!;
    for (let i = LEVELS - 2; i >= 1; i--) {
      u.tLevel.value = down[i]!.texture;
      u.uTexel.value = 1 / coarse.height;
      this.up.render(renderer, coarse, up[i]!);
      coarse = up[i]!;
    }
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width / 2));
    for (let i = 0; i < LEVELS; i++) {
      const h = Math.max(1, Math.round(height / 2 ** (i + 1)));
      this.downTargets[i]!.setSize(w, h);
      this.upTargets[i]!.setSize(w, h);
    }
  }

  override dispose(): void {
    super.dispose();
    for (const t of [...this.downTargets, ...this.upTargets]) t.dispose();
  }
}
