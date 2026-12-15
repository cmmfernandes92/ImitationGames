import { BlendFunction, Effect } from 'postprocessing';

/**
 * Guards the HDR buffer before blur and bloom: NaN, infinite or negative light
 * from any shader would otherwise be smeared across the frame by the blurs
 * (a whole frame turning green or cyan). Cheap: one read, one write.
 */
export class SanitizeEffect extends Effect {
  constructor() {
    super(
      'SanitizeEffect',
      /* glsl */ `
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        c = vec3(isnan(c.r) || isinf(c.r) ? 0.0 : c.r, isnan(c.g) || isinf(c.g) ? 0.0 : c.g, isnan(c.b) || isinf(c.b) ? 0.0 : c.b);
        outputColor = vec4(clamp(c, 0.0, 64.0), inputColor.a);
      }`,
      { blendFunction: BlendFunction.SRC },
    );
  }
}
