import * as THREE from "three";

/**
 * Layer-filtered planar mirror for a level surface: draws only objects enabled on `layer` from under the surface
 * into a half-float render target with mipmaps, leaving empty pixels transparent so the caller can blend a cheaper
 * surround behind them.
 */

export interface LocalMirrorOptions {
  /** Surface height in world y (metres). */
  readonly y?: number;
  /** Target resolution as a fraction of the drawing buffer. */
  readonly scale?: number;
  /** Maximum target height in pixels. */
  readonly cap?: number;
  /** MSAA sample count for the mirror target. */
  readonly samples?: number;
  /** Three.js layer index rendered by the mirror camera. */
  readonly layer?: number;
}

export interface LocalMirror {
  readonly texture: THREE.Texture;
  readonly target: THREE.WebGLRenderTarget;
  /** World point → mirror UV projection matrix. */
  readonly matrix: THREE.Matrix4;
  /** Mirror target dimensions in pixels. */
  readonly size: THREE.Vector2;
  readonly layer: number;
  /** Current surface height in world y (metres). */
  y: number;
  /** Include or exclude an object subtree on the mirror's layer. */
  show(object: THREE.Object3D, shown?: boolean): void;
  /** Renders the reflected layer into `target`; call from the surface mesh's `onBeforeRender`. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

/** Default settings for a local planar mirror. */
export const MIRROR_DEFAULTS = { y: 0, scale: 0.75, cap: 1152, samples: 4, layer: 7 } as const;

/** Creates a layer-filtered planar mirror for a horizontal surface at `y`. */
export function makeLocalMirror(options: LocalMirrorOptions = {}): LocalMirror {
  const O = { ...MIRROR_DEFAULTS, ...options };
  const target = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    samples: O.samples,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.name = "local-mirror";
  const matrix = new THREE.Matrix4();
  const size = new THREE.Vector2(16, 16);

  const eye = new THREE.PerspectiveCamera();
  eye.layers.set(O.layer);
  const UP = new THREE.Vector3(0, 1, 0);
  const on = new THREE.Vector3();
  const camAt = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const turn = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const wasClear = new THREE.Color();
  let busy = false;
  let y = O.y;

  function render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (busy) return;
    camAt.setFromMatrixPosition(camera.matrixWorld);
    if (camAt.y <= y + 1e-3) return;
    on.set(0, y, 0);

    const drawingInto = renderer.getRenderTarget();
    const bw = drawingInto ? drawingInto.width : renderer.domElement.width;
    const bh = drawingInto ? drawingInto.height : renderer.domElement.height;
    const by = Math.min(O.scale, O.cap / bh);
    const w = Math.max(16, Math.ceil((bw * by) / 16) * 16);
    const h = Math.max(16, Math.ceil((bh * by) / 16) * 16);
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    size.set(w, h);

    // Reflect camera eye and look direction across the horizontal surface plane.
    view.subVectors(on, camAt).reflect(UP).negate().add(on);
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(camAt);
    aim.subVectors(on, look).reflect(UP).negate().add(on);
    eye.position.copy(view);
    eye.up.set(0, 1, 0).applyMatrix4(turn).reflect(UP);
    eye.lookAt(aim);
    if ("far" in camera && typeof camera.far === "number") eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    // Oblique near-plane clipping on the surface so geometry underneath is never drawn.
    plane.setFromNormalAndCoplanarPoint(UP, on).applyMatrix4(eye.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = eye.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;

    busy = true;
    const xr = renderer.xr.enabled;
    const shadows = renderer.shadowMap.autoUpdate;
    const redraw = renderer.shadowMap.needsUpdate;
    const auto = renderer.autoClear;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(wasClear);
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    renderer.render(scene, eye);
    renderer.setClearColor(wasClear, alpha);
    renderer.autoClear = auto;
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.shadowMap.needsUpdate = redraw;
    renderer.setRenderTarget(drawingInto);
    const camWithViewport = camera as THREE.Camera & { viewport?: THREE.Vector4 };
    if (camWithViewport.viewport !== undefined) renderer.state.viewport(camWithViewport.viewport);
    busy = false;
  }

  return {
    texture: target.texture,
    target,
    matrix,
    size,
    layer: O.layer,
    get y() { return y; },
    set y(v: number) { y = v; },
    show(object, shown = true) {
      object.traverse((o) => (shown ? o.layers.enable(O.layer) : o.layers.disable(O.layer)));
    },
    render,
    dispose() { target.dispose(); },
  };
}
