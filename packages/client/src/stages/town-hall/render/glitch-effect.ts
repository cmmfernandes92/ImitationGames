import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Matrix4, Uniform, type PerspectiveCamera } from 'three';
import { ARENA_RADIUS } from '../space/layout.ts';

const fragment = /* glsl */ `
uniform float uAmount;
uniform float uTime;
uniform mat4 uUnproject; // clip space to world

float glitchHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (uAmount < 0.002) {
    outputColor = inputColor;
    return;
  }
  // The arena is stable: whatever lies on the floor around the ring is left alone.
  vec4 world = uUnproject * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  world.xyz /= world.w;
  float calm = (1.0 - smoothstep(${(ARENA_RADIUS * 0.8).toFixed(2)}, ${(ARENA_RADIUS * 1.5).toFixed(2)}, length(world.xz))) * (1.0 - smoothstep(0.5, 3.0, world.y));
  float amount = uAmount * (1.0 - calm);

  // On fixed ticks of scene time: some horizontal bands slip sideways, some blocks are read from elsewhere.
  float tick = floor(uTime * 13.0);
  float bands = mix(14.0, 70.0, glitchHash(vec2(tick, 3.0)));
  float band = floor(uv.y * bands);
  float slipped = step(1.0 - 0.12 * amount, glitchHash(vec2(band, tick)));
  float slip = (glitchHash(vec2(band * 3.1, tick + 7.0)) - 0.5) * 0.10 * amount * slipped;
  vec2 block = floor(uv * vec2(16.0, 9.0) * (1.0 + floor(glitchHash(vec2(tick, 5.0)) * 3.0)));
  float moved = step(1.0 - 0.07 * amount, glitchHash(block + tick));
  vec2 offset = vec2(slip, 0.0) + moved * (vec2(glitchHash(block + 1.0), glitchHash(block + 2.0)) - 0.5) * 0.07 * amount;

  // The colours part company where the picture slips.
  float split = 0.002 * amount + abs(slip) * 0.06;
  vec3 color = vec3(
    texture2D(inputBuffer, uv + offset + vec2(split, 0.0)).r,
    texture2D(inputBuffer, uv + offset).g,
    texture2D(inputBuffer, uv + offset - vec2(split, 0.0)).b);
  color *= 1.0 + slipped * 0.12 * amount;
  outputColor = vec4(color, inputColor.a);
}
`;

/**
 * The glitch as it reaches the picture: bands slip, blocks are misread,
 * colours split. It runs on ticks of scene time, so it replays exactly, and it
 * spares the floor of the arena: the ring never tears.
 */
export class GlitchEffect extends Effect {
  private readonly unproject = new Matrix4();
  private readonly camera: PerspectiveCamera;

  constructor(camera: PerspectiveCamera) {
    super('GlitchEffect', fragment, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['uAmount', new Uniform(0)],
        ['uTime', new Uniform(0)],
        ['uUnproject', new Uniform(new Matrix4())],
      ]),
    });
    this.camera = camera;
    this.uniforms.get('uUnproject')!.value = this.unproject;
  }

  /** `amount` 0..1, at this scene time. */
  set(amount: number, time: number): void {
    this.uniforms.get('uAmount')!.value = amount;
    this.uniforms.get('uTime')!.value = time;
  }

  override update(): void {
    this.unproject.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
  }
}
