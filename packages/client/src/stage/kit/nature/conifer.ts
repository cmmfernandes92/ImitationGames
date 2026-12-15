import type * as THREE from "three";
import { range, rng } from "../rng.ts";
import { leafTexture } from "./strip.ts";

/** Paints a dense conifer bough spray texture with transparent background (painted at load). */
export function sprayTexture(seed = 1): THREE.CanvasTexture {
  const w = 256, h = 512, canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D, r = rng(seed * 83 + 19), mid = w / 2;
  g.lineCap = "round";
  const green = (shade: number, lift = 0): string => `rgb(${Math.round((40 + lift * 0.6) * shade)}, ${Math.round((82 + lift) * shade)}, ${Math.round((36 + lift * 0.25) * shade)})`;
  const branchlet = (x0: number, y0: number, x1: number, y1: number, wide: number): void => {
    const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len, n = Math.max(3, Math.floor(len / 5));
    g.strokeStyle = green(range(r, 0.62, 0.8));
    g.lineWidth = wide;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - ux * wide * 0.3, y1 - uy * wide * 0.3); g.stroke();
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, reach = wide * (0.75 - 0.3 * t);
      for (const side of [-1, 1]) {
        const a = Math.atan2(uy, ux) + side * range(r, 0.5, 1.1), l = reach * range(r, 0.8, 1.35);
        g.strokeStyle = green(range(r, 0.75, 1.3), range(r, 0, 26));
        g.lineWidth = range(r, 2.2, 3.4);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
  };
  const pairs = 13;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1), y = h - 30 - t * (h - 86);
    const len = w * 0.47 * Math.min(1, 0.35 + t * 2.6) * Math.pow(1 - t, 0.55) + 8;
    for (const side of [-1, 1]) {
      const sweep = range(r, 0.5, 0.75), x1 = mid + side * len * Math.cos(sweep) * range(r, 0.85, 1.05), y1 = y - len * Math.sin(sweep);
      branchlet(mid, y, x1, y1, 15 - 5 * t);
      if (len > 50) {
        for (const f of [0.4, 0.68]) {
          const bx = mid + (x1 - mid) * f, by = y + (y1 - y) * f, l2 = len * (0.42 - 0.2 * f);
          branchlet(bx, by, bx + side * l2 * 0.25, by - l2 * 0.95, 10);
          branchlet(bx, by, bx + side * l2 * 0.95, by + l2 * 0.18, 10);
        }
      }
    }
  }
  branchlet(mid, h - 4, mid, 22, 15);
  g.strokeStyle = "rgb(54, 40, 26)";
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(mid, h - 2); g.lineTo(mid, h * 0.45); g.stroke();
  return leafTexture(canvas);
}
