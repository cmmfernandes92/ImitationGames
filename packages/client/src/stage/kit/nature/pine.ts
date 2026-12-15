import type * as THREE from "three";
import { range, rng } from "../rng.ts";
import { leafTexture } from "./strip.ts";

/** Paints a pine bough texture with transparent background (painted at load because of clear pixels). */
export function boughTexture(seed = 1): THREE.CanvasTexture {
  const w = 256, h = 512, canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D, r = rng(seed * 59 + 7), mid = w / 2;
  g.lineCap = "round";
  const twig = (x0: number, y0: number, x1: number, y1: number, needle: number): void => {
    const len = Math.hypot(x1 - x0, y1 - y0), along = Math.atan2(y1 - y0, x1 - x0), n = Math.floor(len / 3);
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      for (const side of [-1, 1]) {
        const a = along + side * range(r, 0.55, 1.05), l = needle * range(r, 0.7, 1.2) * (1 - 0.4 * t), shade = range(r, 0.7, 1.25);
        g.strokeStyle = `rgb(${Math.round(34 * shade)}, ${Math.round(74 * shade)}, ${Math.round(34 * shade)})`;
        g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    g.strokeStyle = "rgb(58, 44, 28)";
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  const twigs = 16;
  for (let i = 0; i < twigs; i++) {
    const t = i / (twigs - 1), y = h - 24 - t * (h - 72), len = w * 0.5 * Math.pow(1 - t, 0.65) * Math.min(1, 0.4 + t * 5);
    for (const side of [-1, 1]) twig(mid, y, mid + side * len * 0.82, y - len * 0.7, 15);
  }
  twig(mid, h - 2, mid, 16, 15);
  return leafTexture(canvas);
}
