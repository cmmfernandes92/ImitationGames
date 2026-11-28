import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { softFalloff } from "./textures.ts";

/* ------------------------------------------------------------------ *
 * Screen-space light shafts from one bright source (a moon, a sun).
 *
 *  1. occlusion: at quarter resolution, the scene is drawn flat black
 *     and a soft glow sprite at the source is drawn behind it, so only
 *     the gaps between branches, stones and ridges let light through
 *  2. the occlusion image is smeared radially toward the source
 *  3. the smear is added over the frame in the source's colour
 *
 * Sprites (and anything tagged userData.noRays, like the source's own
 * disc) are hidden for step 1: they would block the source with flat
 * cards.
 * ------------------------------------------------------------------ */

const RADIAL = /* glsl */ `
  uniform sampler2D tOcc; uniform vec2 uLight;
  uniform float uDensity; uniform float uWeight; uniform float uDecay;
  varying vec2 vUv;
  void main() {
    const int SAMPLES = 56;
    vec2 delta = (vUv - uLight) * uDensity / float(SAMPLES);
    vec2 tc = vUv - delta * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float illum = 1.0;
    vec3 c = vec3(0.0);
    for (int i = 0; i < SAMPLES; i++) {
      tc -= delta;
      c += texture2D(tOcc, tc).rgb * illum * uWeight;
      illum *= uDecay;
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

const COMPOSITE = /* glsl */ `
  uniform sampler2D tDiffuse; uniform sampler2D tRays;
  uniform vec3 uTint; uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    gl_FragColor = vec4(base.rgb + texture2D(tRays, vUv).rgb * uTint * uStrength, base.a);
  }`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** A place's `post.rays`: where the light is and how its shafts look. */
export interface RaysOptions {
  /** Where the light is, in the world. */
  readonly source: THREE.Vector3;
  readonly tint?: THREE.ColorRepresentation;
  readonly strength?: number;
  /** The size of the glow the shafts come from, in metres. */
  readonly glow?: number;
  readonly density?: number;
  readonly decay?: number;
  readonly weight?: number;
}

export class RaysPass extends Pass {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly source: THREE.Vector3;
  private readonly strength: number;
  private readonly occ = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly rays = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  private readonly srcScene = new THREE.Scene();
  private readonly sprite: THREE.Sprite;
  private readonly radial: FullScreenQuad;
  private readonly composite: FullScreenQuad;
  private readonly radialUniforms;
  private readonly compositeUniforms;
  private readonly ndc = new THREE.Vector3();

  constructor(scene: THREE.Scene, camera: THREE.Camera, { source, tint = 0xff2a18, strength = 0.5, glow = 48, density = 1.0, decay = 0.97, weight = 0.05 }: RaysOptions) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.source = source.clone();
    this.strength = strength;

    // the light: a soft disc, depth-tested against the black occluders
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softFalloff(), color: 0xffffff, fog: false, depthWrite: false }));
    this.sprite.scale.setScalar(glow);
    this.sprite.position.copy(this.source);
    this.srcScene.add(this.sprite);

    this.radialUniforms = { tOcc: { value: null as THREE.Texture | null }, uLight: { value: new THREE.Vector2() }, uDensity: { value: density }, uWeight: { value: weight }, uDecay: { value: decay } };
    this.radial = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.radialUniforms, vertexShader: VERT, fragmentShader: RADIAL, depthTest: false, depthWrite: false }));
    this.compositeUniforms = { tDiffuse: { value: null as THREE.Texture | null }, tRays: { value: this.rays.texture }, uTint: { value: new THREE.Color(tint) }, uStrength: { value: strength } };
    this.composite = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.compositeUniforms, vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false }));
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width / 4)), h = Math.max(1, Math.round(height / 4));
    this.occ.setSize(w, h);
    this.rays.setSize(w, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    // how much of the source is on screen: full while it is in or near the frame, fading as it leaves; none behind the camera
    const p = this.ndc.copy(this.source).project(this.camera);
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const k = edge <= 1.7 ? 1 : (1.7 - 0.8) / (edge - 0.8);
    const vis = p.z < 1 ? k * k * (3 - 2 * k) : 0;
    this.compositeUniforms.uStrength.value = this.strength * vis;
    this.compositeUniforms.tDiffuse.value = readBuffer.texture;

    if (vis > 0) {
      const hidden: THREE.Object3D[] = [];
      this.scene.traverse((o) => {
        if (o.visible && (o instanceof THREE.Sprite || o.userData.noRays)) {
          o.visible = false;
          hidden.push(o);
        }
      });
      const prevOverride = this.scene.overrideMaterial, prevAutoClear = renderer.autoClear;
      renderer.setRenderTarget(this.occ);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      this.scene.overrideMaterial = this.black;
      renderer.render(this.scene, this.camera);
      this.scene.overrideMaterial = prevOverride;
      for (const o of hidden) o.visible = true;
      renderer.autoClear = false;
      renderer.render(this.srcScene, this.camera);
      renderer.autoClear = prevAutoClear;

      this.radialUniforms.tOcc.value = this.occ.texture;
      this.radialUniforms.uLight.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      renderer.setRenderTarget(this.rays);
      this.radial.render(renderer);
    }

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  override dispose(): void {
    this.occ.dispose();
    this.rays.dispose();
    this.black.dispose();
    this.sprite.material.dispose();
    this.radial.dispose();
    this.composite.dispose();
  }
}
