import type * as THREE from "three";
import { rng } from "../rng.ts";
import { leafTexture } from "./strip.ts";

/** Paints a single fern frond texture with transparent background (painted at load because of clear pixels). */
export function frondTexture(seed = 1): THREE.CanvasTexture {
  const w = 128, h = 512, canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D, r = rng(seed * 77 + 1), mid = w / 2, pairs = 27;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1), y = h - 16 - t * (h - 36);
    const len = w * 0.47 * Math.pow(1 - t, 0.72) * Math.min(1, 0.35 + t * 6), rise = len * (0.3 + 0.3 * t), wide = 3 + 6.5 * (1 - t);
    for (const side of [-1, 1]) {
      const shade = 0.72 + 0.5 * r();
      g.fillStyle = `rgb(${Math.round(92 * shade)}, ${Math.round(150 * shade)}, ${Math.round(44 * shade)})`;
      g.beginPath();
      g.moveTo(mid, y + wide * 0.5);
      g.quadraticCurveTo(mid + side * len * 0.5, y - rise * 0.2 + wide, mid + side * len, y - rise);
      g.quadraticCurveTo(mid + side * len * 0.45, y - rise * 0.75 - wide, mid, y - wide * 0.5);
      g.closePath();
      g.fill();
    }
  }
  g.strokeStyle = "rgb(96, 124, 48)";
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(mid, h - 2); g.lineTo(mid, 12); g.stroke();
  return leafTexture(canvas);
}
