import * as THREE from "three";
import type { StoneRecipe } from "./stone.ts";
import { makeOrb, type EyeSpec } from "./orb.ts";

/**
 * Portraits: each orb photographed once with the page's own renderer (never a second WebGL context), for cards in
 * the overlay. Lit as a studio portrait: a warm lamp high to the left, a cool one behind, the given environment for
 * the rest. The render target is linear and not tone-mapped, so the picture is tone-mapped and encoded here.
 */

export interface Sitter {
  readonly stone: StoneRecipe;
  readonly eyes: EyeSpec;
}

/** Each sitter's portrait, as a PNG data URL, by the key it was given under. `size`: the side, in pixels. */
export function shootPortraits(
  renderer: THREE.WebGLRenderer,
  sitters: Readonly<Record<string, Sitter>>,
  { environment = null, size = 224 }: { readonly environment?: THREE.Texture | null; readonly size?: number } = {},
): Record<string, string> {
  const scene = new THREE.Scene();
  scene.environment = environment;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xffe2c0, 2.6);
  key.position.set(-1.6, 2.2, 2.4);
  const rim = new THREE.DirectionalLight(0x9fb4ff, 1.4);
  rim.position.set(1.8, 1.2, -2.2);
  scene.add(key, rim, new THREE.HemisphereLight(0xcfd6ff, 0x2a1a14, 0.5));
  const radius = 0.25;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 10);
  const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const image = g.createImageData(size, size);
  // linear 0–1 to what a screen shows: a soft shoulder for the bright end (the eyes), then the sRGB curve
  const curve = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * 1.25, t = x / (1 + x * 0.25);
    curve[i] = Math.round(255 * Math.min(1, t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055));
  }

  const before = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), colour: renderer.getClearColor(new THREE.Color()), auto: renderer.shadowMap.autoUpdate };
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  const out: Record<string, string> = {};
  try {
    for (const [id, sitter] of Object.entries(sitters)) {
      const orb = makeOrb({ stone: sitter.stone, eyes: sitter.eyes, radius, seed: 3, shadow: false, light: false });
      scene.add(orb.group);
      // three-quarters on, looking past the camera's shoulder
      orb.lookAt(new THREE.Vector3(0.55, radius + 0.12, 2));
      for (let i = 0; i < 40; i++) orb.update(0.1);
      const mid = orb.hover.getWorldPosition(new THREE.Vector3());
      camera.position.set(mid.x, mid.y + 0.02, mid.z + 1.5);
      camera.lookAt(mid);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const from = ((size - 1 - y) * size + x) * 4, to = (y * size + x) * 4, a = pixels[from + 3] as number;
          // the orb's edge is mixed with the empty background: undo that before the curve
          for (let c = 0; c < 3; c++) image.data[to + c] = curve[a ? Math.min(255, Math.round(((pixels[from + c] as number) * 255) / a)) : 0] as number;
          image.data[to + 3] = a;
        }
      }
      g.putImageData(image, 0, 0);
      out[id] = canvas.toDataURL("image/png");
      scene.remove(orb.group);
      orb.dispose();
    }
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.colour, before.alpha);
    renderer.shadowMap.autoUpdate = before.auto;
    target.dispose();
  }
  return out;
}
