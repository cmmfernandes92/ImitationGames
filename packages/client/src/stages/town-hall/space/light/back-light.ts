import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, PerspectiveCamera, Vector3, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { SharedUniforms } from '../shared-uniforms.ts';

/** The layer of whatever gives light and has no body: the picture of it is what matter lets through. */
const LIGHT_LAYER = 1;

/** The light is drawn at this share of the picture's size: it is only ever seen blurred, through matter. */
const RESOLUTION = 0.25;

/**
 * The light standing in the space, drawn on its own with nothing in front of
 * it: the veils, the haze, the glow of the shafts. Matter reads this picture
 * to show the light behind it, as dark glass would (`lightThrough` in
 * space/matter/transmission.glsl.ts). Its mip levels are the blur of thicker
 * glass.
 *
 * It is the light as the main camera sees it. The floor's reflection is drawn
 * through a mirrored camera, for which this picture is upside down about the
 * horizon; `mirrored()` sets the shared uniforms for that pass.
 */
export class BackLight {
  private readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
  });
  private readonly camera = new PerspectiveCamera();
  private readonly ahead = new Vector3();
  /** Where the horizon is on screen, 0 (bottom) to 1 (top). */
  private horizon = 0.5;
  private width = 1;
  private height = 1;
  private readonly scene: Scene;
  private readonly shared: SharedUniforms;

  constructor(scene: Scene, shared: SharedUniforms) {
    this.scene = scene;
    this.shared = shared;
    this.camera.layers.set(LIGHT_LAYER);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    shared.tBack.value = this.target.texture;
  }

  /** This object gives light that matter lets through. Layers are not inherited: name the meshes themselves. */
  add(...objects: Object3D[]): void {
    for (const object of objects) object.layers.enable(LIGHT_LAYER);
  }

  /** Size of the picture's drawing buffer, in pixels. */
  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.target.setSize(Math.max(1, Math.round(width * RESOLUTION)), Math.max(1, Math.round(height * RESOLUTION)));
    this.direct();
  }

  /** Draw the light as `camera` sees it. Call before anything that reads it. */
  render(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    this.camera.projectionMatrix.copy(camera.projectionMatrix);
    this.camera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.camera.matrixWorld.copy(camera.matrixWorld);
    this.camera.matrixWorldInverse.copy(camera.matrixWorldInverse);

    // The horizon: where a far point at the camera's own height lands on screen.
    camera.getWorldDirection(this.ahead);
    this.ahead.y = 0;
    this.ahead.normalize().multiplyScalar(1e4).add(camera.position).project(camera);
    this.horizon = this.ahead.y * 0.5 + 0.5;

    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(previous);
    this.direct();
  }

  /** Set the shared uniforms for a pass drawn through the camera mirrored in the floor, into a buffer of this size. */
  mirrored(width: number, height: number): void {
    this.shared.uBack.value.set(1 / width, 1 / height, -1, 2 * this.horizon);
  }

  /** Set the shared uniforms for the picture itself. */
  direct(): void {
    this.shared.uBack.value.set(1 / this.width, 1 / this.height, 1, 0);
  }

  dispose(): void {
    this.target.dispose();
  }
}
