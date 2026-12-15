import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { COMPOSITE, LOW, MARCH, VERT, type HexFogUniforms } from "./shaders.ts";

/** Holds this frame's scene depth texture (the stage's DepthTap). */
export interface DepthSource {
  readonly texture: THREE.DepthTexture | null;
}

type Uniform<T> = { value: T };

/**
 * Post-processing pass that draws the hex-cell fog at reduced resolution (whole divisor 1–4) using a shared
 * checkerboard nearest/farthest depth buffer and bilateral upsample with nearest-depth fallback. Reads scene depth
 * exclusively from the supplied `DepthSource`.
 */
export class HexFogPass extends Pass {
  /** Picture pixels across one fog pixel (integer 1–4). */
  readonly k: number;
  /** Raymarch uniforms shared with the owning hex fog. */
  readonly uniforms: HexFogUniforms;
  /** True while the fog has at least one visible cell. */
  wanted = false;
  /** True while the owning place is off screen. */
  away = false;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly depth: DepthSource;
  private readonly low: THREE.WebGLRenderTarget;
  private readonly fog: THREE.WebGLRenderTarget;
  private readonly lowerUniforms: {
    readonly tDepth: Uniform<THREE.Texture | null>;
    readonly uK: Uniform<number>;
  };
  private readonly compositeUniforms: {
    readonly tDiffuse: Uniform<THREE.Texture | null>;
    readonly tFog: Uniform<THREE.Texture>;
    readonly tDepth: Uniform<THREE.Texture | null>;
    readonly tLow: Uniform<THREE.Texture>;
    readonly uK: Uniform<number>;
    readonly uNearFar: Uniform<THREE.Vector2>;
  };
  private readonly lower: FullScreenQuad;
  private readonly march: FullScreenQuad;
  private readonly composite: FullScreenQuad;
  private disposed = false;

  constructor(camera: THREE.PerspectiveCamera, depth: DepthSource, uniforms: HexFogUniforms, scale = 0.5) {
    super();
    this.camera = camera;
    this.depth = depth;
    this.k = Math.min(4, Math.max(1, Math.round(1 / scale) || 2));
    this.uniforms = uniforms;
    uniforms.uK.value = this.k;

    const small = (options: THREE.RenderTargetOptions): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(1, 1, {
        depthBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        ...options,
      });
    // raw depth: a half float cannot hold perspective depth precision
    this.low = small({ type: THREE.FloatType, format: THREE.RedFormat });
    this.fog = small({ type: THREE.HalfFloatType });

    const quad = (name: string, fragmentShader: string, u: Record<string, THREE.IUniform>): FullScreenQuad =>
      new FullScreenQuad(
        new THREE.ShaderMaterial({
          name,
          uniforms: u,
          vertexShader: VERT,
          fragmentShader,
          depthTest: false,
          depthWrite: false,
        }),
      );

    this.lowerUniforms = { tDepth: { value: null }, uK: { value: this.k } };
    this.lower = quad("hex-fog-depth", LOW, this.lowerUniforms);
    this.march = quad("hex-fog-march", MARCH, uniforms);
    this.compositeUniforms = {
      tDiffuse: { value: null },
      tFog: { value: this.fog.texture },
      tDepth: { value: null },
      tLow: { value: this.low.texture },
      uK: { value: this.k },
      uNearFar: { value: new THREE.Vector2(0.05, 900) },
    };
    this.composite = quad("hex-fog-over", COMPOSITE, this.compositeUniforms);
  }

  /** Enables or suspends drawing when the owning place enters or leaves the screen. */
  show(on: boolean): void {
    this.away = !on;
    this.enabled = this.wanted && on;
  }

  override setSize(w: number, h: number): void {
    // the composer may ask for fractional pixels (e.g. 1571 × 1.5); targets use whole pixels
    const fw = Math.ceil(Math.max(1, Math.floor(w)) / this.k);
    const fh = Math.ceil(Math.max(1, Math.floor(h)) / this.k);
    this.low.setSize(fw, fh);
    this.fog.setSize(fw, fh);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const u = this.uniforms;
    const depth = this.depth.texture;
    this.lowerUniforms.tDepth.value = depth;
    renderer.setRenderTarget(this.low);
    this.lower.render(renderer);

    u.tDepth.value = depth;
    u.tLow.value = this.low.texture;
    u.uProjInv.value.copy(this.camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(this.camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    renderer.setRenderTarget(this.fog);
    this.march.render(renderer);

    const cu = this.compositeUniforms;
    cu.tDiffuse.value = readBuffer.texture;
    cu.tDepth.value = depth;
    cu.uNearFar.value.set(this.camera.near, this.camera.far);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.low.dispose();
    this.fog.dispose();
    for (const q of [this.lower, this.march, this.composite]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
