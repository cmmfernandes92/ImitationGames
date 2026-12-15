import { HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, WebGLRenderTarget, type IUniform, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three';

/** Mirrors the world in the floor plane (y = 0). */
const REFLECT_Y = new Matrix4().makeScale(1, -1, 1);

/** The reflection is drawn at this share of the picture's size: it is blurred by the wet floor anyway. */
const RESOLUTION = 0.5;

/**
 * Draws the scene as the floor sees it: through the main camera mirrored in
 * the floor. A point's reflection lands at the very pixel where the floor
 * shows it, so the floor reads this texture with plain screen coordinates.
 *
 * The mirrored view flips triangle winding, so everything reflected must be
 * double-sided. Materials that still need to know front from back (the stone
 * orbs) read the `facing` uniform, which is -1 during this pass.
 */
export class MirrorPass {
  private readonly target: WebGLRenderTarget;
  private readonly camera = new PerspectiveCamera();

  /** What must not appear in the reflection: the floor itself. */
  private readonly hidden: Object3D[] = [];
  private readonly scene: Scene;
  /** Set to -1 while the reflection is drawn, for materials that tell front from back by winding. */
  private readonly facing: IUniform<number>;

  constructor(scene: Scene, facing: IUniform<number>) {
    this.scene = scene;
    this.facing = facing;
    // Four samples: code and wireframes are drawn with alpha-to-coverage, which needs them.
    this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter });
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  get texture(): Texture {
    return this.target.texture;
  }

  /** Size of the reflection's buffer, in pixels. */
  get size(): [width: number, height: number] {
    return [this.target.width, this.target.height];
  }

  /** Leave this object out of the reflection. */
  hide(object: Object3D): void {
    this.hidden.push(object);
  }

  /** Size of the picture's drawing buffer, in pixels. */
  setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, Math.round(width * RESOLUTION)), Math.max(1, Math.round(height * RESOLUTION)));
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    this.camera.projectionMatrix.copy(camera.projectionMatrix);
    this.camera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.camera.matrixWorld.multiplyMatrices(REFLECT_Y, camera.matrixWorld);
    this.camera.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, REFLECT_Y);

    const visible = this.hidden.map((object) => object.visible);
    for (const object of this.hidden) object.visible = false;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    this.facing.value = -1;
    renderer.render(this.scene, this.camera);
    this.facing.value = 1;
    renderer.setRenderTarget(previous);
    this.hidden.forEach((object, i) => (object.visible = visible[i]!));
  }

  dispose(): void {
    this.target.dispose();
  }
}
