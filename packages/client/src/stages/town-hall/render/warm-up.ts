import { WebGLRenderTarget, type Camera, type Object3D, type WebGLRenderer } from 'three';

/**
 * Compiles every shader `scene` needs, in parallel and without freezing the
 * page (KHR_parallel_shader_compile), and resolves when all are ready.
 *
 * three.js builds a different program for the canvas than for a render target
 * (the output colour space is part of the program). The picture is always
 * drawn into render targets, so the shaders are compiled with one bound:
 * compiled for the canvas, they would all be compiled a second time at their
 * first real frame.
 */
export async function compileForTargets(renderer: WebGLRenderer, scene: Object3D, camera: Camera): Promise<void> {
  const target = new WebGLRenderTarget(1, 1);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  // The programs are created (and their parameters read) before the promise is returned.
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(previous);
  await compiled;
  target.dispose();
}

/**
 * Makes everything under `root` visible, so one frame draws (and so compiles
 * and uploads) all of it. Returns the function that puts every object back as
 * it was.
 */
export function revealAll(root: Object3D): () => void {
  const hidden: Object3D[] = [];
  root.traverse((object) => {
    if (object.visible) return;
    hidden.push(object);
    object.visible = true;
  });
  return () => {
    for (const object of hidden) object.visible = false;
  };
}

/**
 * Resolves when the GPU has finished everything asked of it so far. WebGL
 * calls return at once and the work happens later in the browser's GPU
 * process: without this, "loaded" would only mean "queued".
 */
export function gpuSettled(gl: WebGL2RenderingContext, timeoutMs = 30_000): Promise<void> {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return Promise.resolve();
  gl.flush();
  const started = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      const waiting = gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED;
      if (waiting && performance.now() - started < timeoutMs && !gl.isContextLost()) {
        setTimeout(check, 16);
        return;
      }
      gl.deleteSync(sync);
      resolve();
    };
    // A fence is never signalled in the task that made it.
    setTimeout(check, 0);
  });
}
