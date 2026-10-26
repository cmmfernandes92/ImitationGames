import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* GTAO builds its own depth+normal G-buffer from the scene, and sprite
 * quads (halos, smoke, clouds) land in it as flat cards — stamping a hard
 * square of occlusion around every one. They are hidden for the G-buffer
 * render only; the colour they contribute is already in the read buffer. */
class MaskedGTAOPass extends GTAOPass {
  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const hidden = [];
    this.scene.traverse((o) => {
      if (o.visible && (o.isSprite || o.userData.noAO)) {
        o.visible = false;
        hidden.push(o);
      }
    });
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    for (const o of hidden) o.visible = true;
  }
}

/* ------------------------------------------------------------------ *
 * Post pipeline: contact shadows (GTAO) → lamp bloom → tonemap.
 * Falls back to a plain forward render if any pass fails to build,
 * so the scene is never lost to a post-processing problem.
 * ------------------------------------------------------------------ */
export function makePostFX(renderer, scene, camera, {
  ao = true,
  bloom = true,
  aoRadius = 0.85,
  aoIntensity = 0.5,
  bloomStrength = 0.14,
  bloomRadius = 0.45,
  bloomThreshold = 0.95,
  extraPasses = [],   // scene-specific passes, run before bloom
} = {}) {
  const w = innerWidth, h = innerHeight;
  try {
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    let gtao = null;
    if (ao) {
      gtao = new MaskedGTAOPass(scene, camera, w, h);
      gtao.output = GTAOPass.OUTPUT.Default;
      gtao.blendIntensity = aoIntensity;
      // Horizon-based AO: small radius reads as crevice/contact darkening,
      // which is what sells stacked concrete masses.
      gtao.updateGtaoMaterial({
        radius: aoRadius,
        distanceExponent: 1.6,
        thickness: 1.4,
        scale: 1.1,
        samples: 16,
        distanceFallOff: 0.9,
        screenSpaceRadius: false,
      });
      gtao.updatePdMaterial({ lumaPhi: 8, depthPhi: 2.5, normalPhi: 3.5, radius: 3, radiusExponent: 1.6, rings: 2, samples: 12 });
      composer.addPass(gtao);
    }
    for (const p of extraPasses) composer.addPass(p);
    if (bloom) {
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), bloomStrength, bloomRadius, bloomThreshold));
    }
    composer.addPass(new OutputPass());

    return {
      mode: ao && bloom ? 'ao+bloom' : 'post',
      render: () => composer.render(),
      setSize: (width, height) => {
        composer.setSize(width, height);
        if (gtao) gtao.setSize(width, height);
      },
    };
  } catch (err) {
    console.warn('post-processing unavailable, falling back to forward render:', err);
    return {
      mode: 'forward',
      render: () => renderer.render(scene, camera),
      setSize: () => {},
    };
  }
}
