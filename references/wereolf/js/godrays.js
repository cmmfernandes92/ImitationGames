import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { softTexture } from './atmosphere.js';

/* ------------------------------------------------------------------ *
 * Screen-space light shafts from one bright source (the moon).
 *
 *  1. occlusion: at quarter resolution, the scene is drawn flat black
 *     and a soft glow sprite at the source is drawn behind it, so only
 *     the gaps between branches, stones and ridges let light through
 *  2. the occlusion image is smeared radially toward the source
 *  3. the smear is added over the frame in the source's colour
 *
 * Sprites (and anything tagged userData.noRays, like the moon disc) are
 * hidden for step 1 — they would block the source with flat cards.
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

export class GodRaysPass extends Pass {
  constructor(scene, camera, source, { tint = 0xff2a18, strength = 0.5, glow = 48, density = 1.0, decay = 0.97, weight = 0.05 } = {}) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.source = source.clone();

    this.occ = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.rays = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });

    // the light: a soft disc, depth-tested against the black occluders
    this.srcScene = new THREE.Scene();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: 0xffffff, fog: false, depthWrite: false }));
    sprite.scale.setScalar(glow);
    sprite.position.copy(this.source);
    this.srcScene.add(sprite);

    this.radial = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tOcc: { value: null }, uLight: { value: new THREE.Vector2() }, uDensity: { value: density }, uWeight: { value: weight }, uDecay: { value: decay } },
      vertexShader: VERT, fragmentShader: RADIAL, depthTest: false, depthWrite: false,
    }));
    this.composite = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tRays: { value: this.rays.texture }, uTint: { value: new THREE.Color(tint) }, uStrength: { value: strength } },
      vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false,
    }));
    this.strength = strength;
    this._ndc = new THREE.Vector3();
  }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width / 4)), h = Math.max(1, Math.round(height / 4));
    this.occ.setSize(w, h);
    this.rays.setSize(w, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    // how much of the source is on screen: fade out as it leaves the frame or goes behind
    const p = this._ndc.copy(this.source).project(this.camera);
    const ahead = this._ndc.z < 1;
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const vis = ahead ? THREE.MathUtils.smoothstep(1.7, 0.8, edge) : 0;
    this.composite.material.uniforms.uStrength.value = this.strength * vis;
    this.composite.material.uniforms.tDiffuse.value = readBuffer.texture;

    if (vis > 0) {
      const hidden = [];
      this.scene.traverse((o) => {
        if (o.visible && (o.isSprite || o.userData.noRays)) { o.visible = false; hidden.push(o); }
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

      this.radial.material.uniforms.tOcc.value = this.occ.texture;
      this.radial.material.uniforms.uLight.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      renderer.setRenderTarget(this.rays);
      this.radial.render(renderer);
    }

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  dispose() {
    this.occ.dispose(); this.rays.dispose(); this.black.dispose();
    this.radial.dispose(); this.composite.dispose();
  }
}
