import * as THREE from "three";
import type { Random } from "../rng.ts";

/** The canvas the texture recipes paint on, and the strokes several of them share. */

export type Ctx = CanvasRenderingContext2D;
export type Rgb = readonly [number, number, number];

/** A number from a typed array or tuple at an index the loop has already bounded. */
export const at = (a: ArrayLike<number>, i: number): number => a[i] as number;

export function surface(size: number): { c: HTMLCanvasElement; x: Ctx } {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return { c, x: c.getContext("2d") as Ctx };
}

/** The canvas as an sRGB-tagged (unless `srgb` is false), repeat-wrapped texture. */
export function finish(c: HTMLCanvasElement, { repeat = 1, srgb = true }: { repeat?: number; srgb?: boolean } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fine light and dark specks. */
export function grain(r: Random, x: Ctx, size: number, amount = 0.05, density = 0.09): void {
  for (let i = 0; i < size * size * density; i++) {
    const v = r() > 0.5 ? 255 : 0;
    x.fillStyle = `rgba(${v},${v},${v},${amount})`;
    x.fillRect(r() * size, r() * size, 1.6, 1.6);
  }
}

/** Soft round stains, dark (or light). */
export function blotches(r: Random, x: Ctx, size: number, count: number, radius: number, alpha: number, light = false): void {
  for (let i = 0; i < count; i++) {
    const px = r() * size, py = r() * size;
    const rad = radius * (0.4 + r());
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    const c = light ? "255,255,255" : "0,0,0";
    g.addColorStop(0, `rgba(${c},${alpha})`);
    g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
}
