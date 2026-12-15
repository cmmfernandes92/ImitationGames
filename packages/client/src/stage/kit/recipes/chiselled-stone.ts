import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, surface, type Ctx, type Rgb } from "./canvas.ts";
import type { Field } from "./tile-noise.ts";

/** A chiselled stone's options: `tint` sRGB 0…255; `marks` how many cuts (1 = as drawn); `cut` how dark a cut; `streaks` how strong the damp runs (0 = none); `contrast` the mottling. */
export interface ChiselledOptions {
  readonly size?: number; readonly tint?: Rgb; readonly seed?: number; readonly marks?: number; readonly cut?: number; readonly streaks?: number; readonly contrast?: number;
}

/**
 * Chiselled stone: a dressed face worked all over with a point. Thousands of short curved cuts every way, each a dark
 * groove with a pale lip; runs of damp down the face in streaks; a slow mottling. Tileable, as the other stones.
 */
function paintChiselledStone({ size = 1024, tint = [112, 107, 104], seed = 7, marks = 1, cut = 1, streaks = 1, contrast = 1 }: ChiselledOptions = {}): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  let s = seed >>> 0 || 1;
  const r = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  // periodic value noise, nx × ny cells across the tile (unequal counts stretch it, and it still tiles)
  const octave = (cx: number, cy = cx): Field => {
    const nx = Math.max(1, Math.round(cx)), ny = Math.max(1, Math.round(cy));
    const L = Float32Array.from({ length: nx * ny }, r), kx = nx / size, ky = ny / size;
    return (x, y) => {
      const fx = x * kx, fy = y * ky, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x0 = ix % nx, y0 = iy % ny, x1 = (x0 + 1) % nx, y1 = (y0 + 1) % ny;
      const a = at(L, y0 * nx + x0), b = at(L, y0 * nx + x1), c = at(L, y1 * nx + x0), d = at(L, y1 * nx + x1);
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
  };
  const fbm = (periods: readonly number[]): Field => {
    const os = periods.map((n) => octave(n));
    return (x, y) => { let v = 0, w = 0, a = 1; for (const o of os) { v += o(x, y) * a; w += a; a *= 0.55; } return v / w; };
  };
  const broad = fbm([3, 6]), mottle = fbm([12, 24, 48]), grit = fbm([size / 8, size / 4]);
  // damp: narrow runs, and wider ones, both long down the face
  const thin = octave(size / 5, 3), wide = octave(size / 28, 2), where = octave(5, 2);

  const C = surface(size), H = surface(size), R = surface(size);
  const ci = C.x.createImageData(size, size), hi = H.x.createImageData(size, size), ri = R.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const b = broad(x, y), m = mottle(x, y), g = grit(x, y);
      const run = streaks * Math.max(0, where(x, y) - 0.3) * (0.5 * Math.max(0, thin(x, y) - 0.5) + 0.55 * Math.max(0, wide(x, y) - 0.52));
      const tone = 1 + contrast * (0.26 * (b - 0.5) + 0.34 * (m - 0.5) + 0.2 * (g - 0.5)) - run;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) ci.data[i + c] = Math.max(0, Math.min(255, at(tint, c) * tone));
      hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = Math.max(0, Math.min(255, (0.55 + 0.3 * (g - 0.5) + 0.2 * (m - 0.5)) * 255));
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = Math.max(0, Math.min(255, (0.86 + 0.14 * (1 - g) - 0.5 * run) * 255));
      ci.data[i + 3] = hi.data[i + 3] = ri.data[i + 3] = 255;
    }
  }
  C.x.putImageData(ci, 0, 0); H.x.putImageData(hi, 0, 0); R.x.putImageData(ri, 0, 0);

  // the cuts: short, bent, every way. Most are a groove (dark, low) with its lip (pale, high) beside it; the rest
  // are the pale scuffs the point left where it skidded. Drawn on sheets of their own and laid on a little soft, so
  // no cut is a hairline.
  const k = size / 1024, count = Math.round(5200 * marks * k * k);
  const MC = surface(size), MH = surface(size);
  for (const ctx of [MC.x, MH.x]) ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const px = r() * size, py = r() * size, a = r() * Math.PI * 2, len = (7 + r() * 17) * k, bend = (r() - 0.5) * 1.1 * len;
    const dx = Math.cos(a), dy = Math.sin(a), width = (1.8 + r() * 2.6) * k, dark = (0.1 + r() * 0.14) * cut, scuff = r() < 0.4;
    const stroke = (ctx: Ctx, ox: number, oy: number, style: string, w: number): void => {
      ctx.strokeStyle = style; ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(px + ox - dx * len / 2, py + oy - dy * len / 2);
      ctx.quadraticCurveTo(px + ox - dy * bend, py + oy + dx * bend, px + ox + dx * len / 2, py + oy + dy * len / 2);
      ctx.stroke();
    };
    // near an edge it is drawn again across it, so the tile repeats
    const xs = px < 50 * k ? [0, size] : px > size - 50 * k ? [0, -size] : [0], ys = py < 50 * k ? [0, size] : py > size - 50 * k ? [0, -size] : [0];
    for (const ox of xs) for (const oy of ys) {
      if (scuff) {
        stroke(MC.x, ox, oy, `rgba(255,255,255,${dark * 0.7})`, width * 1.3);
        stroke(MH.x, ox, oy, "rgba(255,255,255,0.12)", width * 1.3);
      } else {
        stroke(MC.x, ox + 1.4 * k, oy + 1.4 * k, `rgba(255,255,255,${dark * 0.55})`, width);
        stroke(MC.x, ox, oy, `rgba(0,0,0,${dark * 1.25})`, width);
        stroke(MH.x, ox + 1.4 * k, oy + 1.4 * k, "rgba(255,255,255,0.18)", width);
        stroke(MH.x, ox, oy, "rgba(0,0,0,0.38)", width * 1.2);
      }
    }
  }
  for (const [to, from] of [[C.x, MC.c], [H.x, MH.c]] as const) { to.filter = `blur(${(0.9 * k).toFixed(2)}px)`; to.drawImage(from, 0, 0); to.filter = "none"; }
  // (anisotropy 8, not the other stones' 4)
  const finish = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: finish(C.c, true), bump: finish(H.c, false), rough: finish(R.c, false) };
}

/** Chiselled stone, as colour, height and roughness maps (a `StoneMaps`; the type is not imported, so the recipe's freshness hash stays its own). */
export const chiselledStone = defineRecipe("kit/chiselled-stone", paintChiselledStone);
