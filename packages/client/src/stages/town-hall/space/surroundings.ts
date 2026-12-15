import { CubeCamera, HalfFloatType, PMREMGenerator, WebGLCubeRenderTarget, type Object3D, type Scene, type Texture, type Vector3, type WebGLRenderer } from 'three';

/** Edge of the cube the space is captured into, in pixels: what glossy things mirror is blurred anyway. */
const SIZE = 256;

/**
 * Captures what a point in the space sees all around it, as an environment
 * map a physical material can mirror (a cube render, pre-filtered for every
 * roughness). Made a few times at start-up, never per frame.
 */
export class SurroundingsProbe {
  private readonly target = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType });
  private readonly camera = new CubeCamera(0.3, 400, this.target);
  private readonly filter: PMREMGenerator;
  private readonly renderer: WebGLRenderer;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.filter = new PMREMGenerator(renderer);
  }

  /** The surroundings of `at`, without the objects in `hidden`. The texture is the caller's to keep. */
  capture(scene: Scene, at: Vector3, hidden: readonly Object3D[]): Texture {
    const visible = hidden.map((object) => object.visible);
    for (const object of hidden) object.visible = false;
    const previous = this.renderer.getRenderTarget();
    this.camera.position.copy(at);
    this.camera.update(this.renderer, scene);
    const filtered = this.filter.fromCubemap(this.target.texture).texture;
    this.renderer.setRenderTarget(previous);
    hidden.forEach((object, i) => (object.visible = visible[i]!));
    return filtered;
  }

  /** Frees the capture cube and the filter. The filtered maps already handed out stay valid. */
  dispose(): void {
    this.target.dispose();
    this.filter.dispose();
  }
}
