import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform } from 'three';

/** Knobs of the lens pass. Plain data for the panel. */
export interface LensParams {
  /** Chromatic aberration: red and blue part toward the edges of the frame. */
  aberration: number;
  vignette: number;
  grain: number;
  /** 0..1: how hard the blacks are pushed down and the whites up. */
  contrast: number;
  /** 1 = as rendered. */
  saturation: number;
}

export const DEFAULT_LENS: LensParams = { aberration: 0.0012, vignette: 0.6, grain: 0.018, contrast: 0.55, saturation: 1.25 };

// Chromatic aberration, vignette and grain.
const fragment = /* glsl */ `
uniform float uAberration;
uniform float uVignette;
uniform float uGrain;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uTime;

float lensHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 c = uv * 2.0 - 1.0;
  vec2 d = c * dot(c, c) * uAberration;
  // Each channel averages a short run of offsets, so a hairline of light gets
  // soft coloured edges instead of splitting into a cyan line and a red line.
  vec3 color = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float k = (float(i) + 0.5) / 4.0;
    vec3 a = texture2D(inputBuffer, uv + d * k).rgb;
    vec3 b = texture2D(inputBuffer, uv - d * k).rgb;
    color += vec3(a.r, (a.g + b.g) * 0.5, b.b);
  }
  color *= 0.25;

  // The grade: black, white and saturated violet, with few midtones.
  color = clamp(color, 0.0, 1.0);
  color = mix(color, color * color * (3.0 - 2.0 * color), uContrast);
  color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uSaturation), 0.0);

  float falloff = 1.0 - smoothstep(0.35, 1.6, length(c * vec2(1.0, 1.15)));
  color *= mix(1.0, falloff, uVignette);
  // Grain belongs to the picture's light: none in total darkness.
  color += (lensHash(gl_FragCoord.xy + fract(uTime * 7.31) * 917.0) - 0.5) * uGrain * 0.25 * uExposure;
  outputColor = vec4(max(color, 0.0) * uExposure, inputColor.a);
}
`;

/** The last pass: the grade, chromatic aberration, vignette, grain, and the master exposure (0 = a black frame). */
export class LensEffect extends Effect {
  constructor() {
    super('LensEffect', fragment, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform>([
        ['uAberration', new Uniform(DEFAULT_LENS.aberration)],
        ['uVignette', new Uniform(DEFAULT_LENS.vignette)],
        ['uGrain', new Uniform(DEFAULT_LENS.grain)],
        ['uExposure', new Uniform(1)],
        ['uContrast', new Uniform(DEFAULT_LENS.contrast)],
        ['uSaturation', new Uniform(DEFAULT_LENS.saturation)],
        ['uTime', new Uniform(0)],
      ]),
    });
  }

  apply(p: LensParams): void {
    this.uniforms.get('uAberration')!.value = p.aberration;
    this.uniforms.get('uVignette')!.value = p.vignette;
    this.uniforms.get('uGrain')!.value = p.grain;
    this.uniforms.get('uContrast')!.value = p.contrast;
    this.uniforms.get('uSaturation')!.value = p.saturation;
  }

  /** `exposure` 0..1 at this scene time (the grain is seeded by it, so a still replays). */
  set(exposure: number, time: number): void {
    this.uniforms.get('uExposure')!.value = exposure;
    this.uniforms.get('uTime')!.value = time;
  }
}
