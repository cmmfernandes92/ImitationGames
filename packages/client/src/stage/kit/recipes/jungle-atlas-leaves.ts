import { range, type Random } from "../rng.ts";
import type { Ctx, Rgb } from "./canvas.ts";

/** Leaf tile painters and colour/vein drawing helpers for the jungle foliage atlas (`jungle-atlas.ts`). */

/** Formats an RGB tuple (0–255) as a CSS `rgba(...)` string. */
export const rgb = (c: Rgb, a = 1): string => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
export const mixc = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/** Outline of an arrow-shaped leaf, root notch at the bottom, tip at the top. */
function earPath(g: Ctx, w: number, h: number, round = 0): void {
  const X = (u: number): number => w * (0.5 + (u - 0.5) * (1 + 0.04 * round)), Y = (v: number): number => h * v;
  g.beginPath();
  g.moveTo(X(0.5), Y(0.79));
  g.bezierCurveTo(X(0.47), Y(0.9), X(0.4), Y(0.985), X(0.31), Y(0.975));
  g.bezierCurveTo(X(0.13), Y(0.955), X(0.015), Y(0.8), X(0.03), Y(0.6 - 0.05 * round));
  g.bezierCurveTo(X(0.05), Y(0.36 - 0.12 * round), X(0.37 - 0.15 * round), Y(0.2 - 0.11 * round), X(0.5), Y(0.025));
  g.bezierCurveTo(X(0.63 + 0.15 * round), Y(0.2 - 0.11 * round), X(0.95), Y(0.36 - 0.12 * round), X(0.97), Y(0.6 - 0.05 * round));
  g.bezierCurveTo(X(0.985), Y(0.8), X(0.87), Y(0.955), X(0.69), Y(0.975));
  g.bezierCurveTo(X(0.6), Y(0.985), X(0.53), Y(0.9), X(0.5), Y(0.79));
  g.closePath();
}

export interface VeinOptions {
  readonly rootY?: number;
  readonly tipY?: number;
  readonly pairs?: number;
  readonly reach?: number;
  readonly color: Rgb;
  readonly glow?: Rgb | null;
  readonly wide?: number;
  readonly lobes?: boolean;
  readonly fine?: boolean;
}

/** Veins of a leaf with one midrib from `(0.5, rootY)` to its tip: side veins in pairs, sweeping out and forward. */
export function veins(g: Ctx, w: number, h: number, r: Random, { rootY = 0.79, tipY = 0.04, pairs = 7, reach = 0.44, color, glow = null, wide = 0.012, lobes = true, fine = true }: VeinOptions): void {
  g.lineCap = "round";
  const mid = w / 2, y0 = h * rootY, y1 = h * tipY;
  const stroke = (path: () => void, width: number): void => {
    if (glow) { g.strokeStyle = rgb(glow, 0.32); g.lineWidth = width * 3.2; path(); g.stroke(); }
    g.strokeStyle = rgb(color); g.lineWidth = width; path(); g.stroke();
  };
  const sides: { y: number; s: number; out: number; rise: number; t: number }[] = [];
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.35) / pairs, y = y0 + (y1 - y0) * t, out = w * reach * Math.sin(Math.PI * (0.16 + 0.8 * t)) ** 0.7 * (0.95 + 0.1 * r());
    for (const s of [-1, 1]) sides.push({ y, s, out, rise: h * (0.1 + 0.07 * (1 - t)), t });
  }
  if (lobes) for (const s of [-1, 1]) { sides.push({ y: y0, s, out: w * 0.36, rise: -h * 0.1, t: 0 }); sides.push({ y: y0, s, out: w * 0.22, rise: -h * 0.165, t: 0 }); }
  if (fine) {
    g.strokeStyle = rgb(color, 0.3); g.lineWidth = Math.max(1, w * 0.0028);
    for (const v of sides) for (let k = 1; k <= 5; k++) {
      const f = k / 6, x = mid + v.s * v.out * f, y = v.y - v.rise * f * f;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + v.s * w * 0.02, y - h * 0.035, x + v.s * w * 0.005, y - h * 0.075 * (1 - 0.5 * v.t)); g.stroke();
    }
  }
  for (const v of sides) stroke(() => { g.beginPath(); g.moveTo(mid, v.y); g.quadraticCurveTo(mid + v.s * v.out * 0.55, v.y - v.rise * 0.2, mid + v.s * v.out, v.y - v.rise); }, w * wide * (1 - 0.45 * v.t));
  stroke(() => { g.beginPath(); g.moveTo(mid, y0); g.lineTo(mid, y1); }, w * wide * 1.9);
}

/** Soft mottling ellipses inside the current clip region. */
export function mottle(g: Ctx, w: number, h: number, r: Random, tones: readonly Rgb[], n = 46, big = 0.16): void {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rgb(tones[Math.floor(r() * tones.length)] as Rgb, range(r, 0.1, 0.28));
    g.beginPath(); g.ellipse(r() * w, r() * h, w * range(r, 0.03, big), h * range(r, 0.02, big * 0.7), r() * 3.14, 0, 6.2832); g.fill();
  }
}

interface EarPalette {
  readonly leaf?: Rgb;
  readonly pale?: Rgb;
  readonly dark?: Rgb;
  readonly vein?: Rgb;
  readonly flush?: Rgb | null;
}

function paintEar(g: Ctx, w: number, h: number, r: Random, { leaf = [44, 122, 40], pale = [128, 176, 52], dark = [20, 70, 30], vein = [206, 36, 58], flush = null }: EarPalette = {}): Rgb {
  g.save(); earPath(g, w, h); g.clip();
  const grad = g.createRadialGradient(w / 2, h * 0.62, w * 0.04, w / 2, h * 0.55, w * 0.56);
  if (flush) { grad.addColorStop(0, rgb(flush)); grad.addColorStop(0.42, rgb(mixc(flush, leaf, 0.45))); grad.addColorStop(0.78, rgb(leaf)); grad.addColorStop(1, rgb(dark)); }
  else { grad.addColorStop(0, rgb(pale)); grad.addColorStop(0.6, rgb(leaf)); grad.addColorStop(1, rgb(dark)); }
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  mottle(g, w, h, r, flush ? [flush, leaf, dark] : [pale, dark, leaf]);
  veins(g, w, h, r, { color: vein, glow: flush ? mixc(vein, [255, 120, 120], 0.4) : mixc(vein, [255, 150, 110], 0.5) });
  g.strokeStyle = rgb(dark, 0.7); g.lineWidth = w * 0.022; earPath(g, w, h); g.stroke();
  g.restore();
  return leaf;
}

/** Leaf tile painters (`ear`, `caladium`, `monstera`, `umbrella`, `spray`, `paddle`, `frond`, `blade`, `vine`, `litter`). */
export const JUNGLE_LEAF_PAINTERS = {
  ear: (g: Ctx, w: number, h: number, r: Random): Rgb => paintEar(g, w, h, r),
  caladium: (g: Ctx, w: number, h: number, r: Random): Rgb => paintEar(g, w, h, r, { leaf: [52, 118, 40], dark: [22, 66, 30], vein: [150, 12, 40], flush: [214, 38, 62] }),
  monstera(g: Ctx, w: number, h: number, r: Random): Rgb {
    const leaf: Rgb = [30, 100, 40], dark: Rgb = [14, 58, 28], pale: Rgb = [84, 150, 56];
    g.save(); earPath(g, w, h, 1); g.clip();
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, rgb(dark)); grad.addColorStop(0.5, rgb(mixc(leaf, pale, 0.35))); grad.addColorStop(1, rgb(dark));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    mottle(g, w, h, r, [pale, dark]);
    veins(g, w, h, r, { color: pale, pairs: 6, reach: 0.47, fine: false, wide: 0.011 });
    g.strokeStyle = rgb(dark, 0.7); g.lineWidth = w * 0.02; earPath(g, w, h, 1); g.stroke();
    g.restore();
    g.globalCompositeOperation = "destination-out";
    g.lineCap = "round"; g.strokeStyle = "#000"; g.fillStyle = "#000";
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.86) / 6.4, y = h * (0.79 - 0.75 * t), into = w * range(r, 0.13, 0.2);
      for (const s of [-1, 1]) {
        g.lineWidth = w * range(r, 0.022, 0.034) * (1 - 0.4 * t);
        g.beginPath(); g.moveTo(w / 2 + s * into, y - h * 0.035); g.quadraticCurveTo(w / 2 + s * w * 0.32, y - h * 0.085, w / 2 + s * w * 0.56, y - h * 0.16); g.stroke();
        if (i < 5 && r() < 0.75) { g.beginPath(); g.ellipse(w / 2 + s * w * range(r, 0.07, 0.11), y - h * 0.075, w * 0.022, h * 0.012, -s * 0.5, 0, 6.2832); g.fill(); }
      }
    }
    g.globalCompositeOperation = "source-over";
    return leaf;
  },
  umbrella(g: Ctx, w: number, h: number, r: Random): Rgb {
    const leaf: Rgb = [40, 104, 38], dark: Rgb = [20, 66, 28], pale: Rgb = [108, 156, 60];
    const cx = w / 2, cy = h * 0.6, lobes = 9;
    g.lineCap = "round";
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < lobes; i++) {
      const a = -Math.PI / 2 + (i - (lobes - 1) / 2) * 0.66, long = w * (0.4 - 0.1 * Math.abs(i - (lobes - 1) / 2) / lobes) * range(r, 0.92, 1.05), wide = w * 0.085;
      const dx = Math.cos(a), dy = Math.sin(a), sx = -dy, sy = dx;
      const P = (f: number, s: number): [number, number] => [cx + dx * long * f + sx * wide * s, cy + dy * long * f + sy * wide * s];
      if (pass === 0) {
        g.fillStyle = rgb(shade(mixc(leaf, pale, 0.3 * r()), range(r, 0.85, 1.1)));
        g.beginPath(); g.moveTo(cx, cy);
        g.bezierCurveTo(...P(0.3, 0.45), ...P(0.72, 1.25), ...P(1, 0));
        g.bezierCurveTo(...P(0.72, -1.25), ...P(0.3, -0.45), cx, cy);
        g.fill();
        g.strokeStyle = rgb(dark, 0.55); g.lineWidth = w * 0.008; g.stroke();
      } else {
        g.strokeStyle = rgb(pale); g.lineWidth = w * 0.011;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(...P(0.94, 0)); g.stroke();
        g.strokeStyle = rgb(pale, 0.45); g.lineWidth = w * 0.004;
        for (let k = 1; k < 8; k++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(...P(0.1 + k * 0.1, 0)); g.lineTo(...P(0.17 + k * 0.1, s * 0.85 * Math.sin((k / 8) * 3.14))); g.stroke(); }
      }
    }
    g.strokeStyle = rgb([112, 96, 50]); g.lineWidth = w * 0.02;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, h * 0.985); g.stroke();
    return leaf;
  },
  spray(g: Ctx, w: number, h: number, r: Random): Rgb {
    const leaf: Rgb = [36, 104, 38], pale: Rgb = [96, 158, 50], dark: Rgb = [16, 60, 28];
    const one = (x: number, y: number, a: number, long: number, tone: Rgb): void => {
      const dx = Math.cos(a), dy = Math.sin(a), sx = -dy, sy = dx, wide = long * 0.24;
      g.fillStyle = rgb(tone);
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + dx * long * 0.45 + sx * wide, y + dy * long * 0.45 + sy * wide, x + dx * long, y + dy * long);
      g.quadraticCurveTo(x + dx * long * 0.45 - sx * wide, y + dy * long * 0.45 - sy * wide, x, y);
      g.fill();
      g.strokeStyle = rgb(mixc(tone, pale, 0.6), 0.8); g.lineWidth = Math.max(1.5, long * 0.02);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * long * 0.9, y + dy * long * 0.9); g.stroke();
    };
    const twig = (x0: number, y0: number, a: number, long: number, depth: number): void => {
      const n = Math.round(long / (w * 0.055));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = x0 + Math.cos(a) * long * t, y = y0 + Math.sin(a) * long * t;
        for (const s of [-1, 1]) if (r() < 0.9) one(x, y, a + s * range(r, 0.55, 1.15), w * range(r, 0.15, 0.24) * (1 - 0.3 * t), shade(mixc(leaf, r() < 0.3 ? pale : dark, r() * 0.6), range(r, 0.8, 1.15)));
        if (depth && k > 1 && k < n && r() < 0.5) twig(x, y, a + (r() < 0.5 ? -1 : 1) * range(r, 0.5, 0.9), long * (1 - t) * 0.75, depth - 1);
      }
      one(x0 + Math.cos(a) * long, y0 + Math.sin(a) * long, a, w * 0.2, mixc(leaf, pale, 0.5));
    };
    twig(w / 2, h * 0.98, -Math.PI / 2, h * 0.76, 2);
    g.strokeStyle = rgb([70, 54, 34]); g.lineWidth = w * 0.014;
    g.beginPath(); g.moveTo(w / 2, h * 0.995); g.lineTo(w / 2, h * 0.6); g.stroke();
    return leaf;
  },
  paddle(g: Ctx, w: number, h: number, r: Random): Rgb {
    const leaf: Rgb = [50, 132, 42], pale: Rgb = [150, 196, 70], dark: Rgb = [22, 80, 32];
    const outline = (): void => {
      g.beginPath(); g.moveTo(w * 0.5, h * 0.99);
      g.bezierCurveTo(w * 0.46, h * 0.93, w * 0.06, h * 0.84, w * 0.05, h * 0.55);
      g.bezierCurveTo(w * 0.04, h * 0.27, w * 0.3, h * 0.04, w * 0.5, h * 0.015);
      g.bezierCurveTo(w * 0.7, h * 0.04, w * 0.96, h * 0.27, w * 0.95, h * 0.55);
      g.bezierCurveTo(w * 0.94, h * 0.84, w * 0.54, h * 0.93, w * 0.5, h * 0.99);
      g.closePath();
    };
    g.save(); outline(); g.clip();
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, rgb(dark)); grad.addColorStop(0.28, rgb(leaf)); grad.addColorStop(0.5, rgb(mixc(leaf, pale, 0.5))); grad.addColorStop(0.72, rgb(leaf)); grad.addColorStop(1, rgb(dark));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 64; i++) {
      const y = h * (0.97 - 0.95 * (i / 64));
      g.strokeStyle = i % 2 ? rgb(dark, 0.3) : rgb(pale, 0.26); g.lineWidth = h * 0.004;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w / 2 + s * w * 0.5, y - h * 0.035); g.stroke(); }
    }
    g.strokeStyle = rgb(mixc(pale, [220, 220, 120], 0.4)); g.lineWidth = w * 0.045; g.lineCap = "round";
    g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, h * 0.04); g.stroke();
    g.restore();
    g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000";
    for (let i = 0; i < 9; i++) {
      const s = i % 2 ? 1 : -1, y = h * range(r, 0.12, 0.84), into = w * range(r, 0.14, 0.3), gap = h * range(r, 0.008, 0.02);
      g.beginPath(); g.moveTo(w / 2 + s * (w * 0.5 - into), y); g.lineTo(w / 2 + s * w * 0.52, y - h * 0.024 - gap); g.lineTo(w / 2 + s * w * 0.52, y - h * 0.024 + gap); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = "source-over";
    return leaf;
  },
  frond(g: Ctx, w: number, h: number, r: Random): Rgb {
    const mid = w / 2, pairs = 25;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1), y = h - 18 - t * (h - 40);
      const len = w * 0.46 * Math.pow(1 - t, 0.72) * Math.min(1, 0.35 + t * 6), rise = len * (0.3 + 0.3 * t), wide = 5 + 12 * (1 - t);
      for (const side of [-1, 1]) {
        const k = 0.72 + 0.5 * r();
        g.fillStyle = rgb([70 * k, 150 * k, 44 * k]);
        g.beginPath();
        g.moveTo(mid, y + wide * 0.5);
        g.quadraticCurveTo(mid + side * len * 0.5, y - rise * 0.2 + wide, mid + side * len, y - rise);
        g.quadraticCurveTo(mid + side * len * 0.45, y - rise * 0.75 - wide, mid, y - wide * 0.5);
        g.closePath(); g.fill();
      }
    }
    g.strokeStyle = rgb([92, 124, 46]); g.lineWidth = 5;
    g.beginPath(); g.moveTo(mid, h - 2); g.lineTo(mid, 14); g.stroke();
    return [60, 128, 40];
  },
  blade(g: Ctx, w: number, h: number, r: Random): Rgb {
    const body: Rgb = [244, 238, 226], rim: Rgb = [112, 44, 52], spine: Rgb = [86, 18, 30];
    const half = (v: number): number => w * 0.36 * Math.pow(v, 0.62) + 1;
    g.beginPath(); g.moveTo(w / 2, h * 0.012);
    for (let k = 1; k <= 24; k++) g.lineTo(w / 2 + half(k / 24), h * (0.012 + 0.978 * (k / 24)));
    for (let k = 24; k >= 1; k--) g.lineTo(w / 2 - half(k / 24), h * (0.012 + 0.978 * (k / 24)));
    g.closePath();
    g.save(); g.clip();
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, rgb(rim)); grad.addColorStop(0.2, rgb(body)); grad.addColorStop(0.5, rgb(shade(body, 0.86))); grad.addColorStop(0.8, rgb(body)); grad.addColorStop(1, rgb(rim));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) { g.strokeStyle = rgb(rim, range(r, 0.06, 0.2)); g.lineWidth = range(r, 1, 3); const x = w * range(r, 0.2, 0.8); g.beginPath(); g.moveTo(x, h); g.lineTo(w / 2 + (x - w / 2) * 0.1, 0); g.stroke(); }
    g.restore();
    g.fillStyle = rgb(spine);
    for (let k = 2; k < 40; k++) {
      const v = k / 40, y = h * (0.012 + 0.978 * v), x = half(v);
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * (x - 2), y + 5); g.lineTo(w / 2 + s * (x + 6.5), y - 5); g.lineTo(w / 2 + s * (x - 2), y - 4); g.closePath(); g.fill(); }
    }
    return [200, 170, 160];
  },
  vine(g: Ctx, w: number, h: number, r: Random): Rgb {
    const stem: Rgb = [74, 84, 40], leaf: Rgb = [70, 150, 48], dark: Rgb = [30, 92, 36];
    g.lineCap = "round";
    const X = (y: number): number => w / 2 + Math.sin(y * 0.021) * w * 0.12 + Math.sin(y * 0.055 + 1) * w * 0.05;
    for (let k = 0; k < 20; k++) {
      const y = h * (0.97 - 0.94 * (k / 20)), s = k % 2 ? 1 : -1, x = X(y), long = w * range(r, 0.26, 0.36), a = -Math.PI / 2 + s * range(r, 0.8, 1.35);
      const dx = Math.cos(a), dy = Math.sin(a), sx = -dy, sy = dx, wide = long * 0.42;
      g.fillStyle = rgb(shade(mixc(leaf, dark, r() * 0.7), range(r, 0.85, 1.12)));
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + dx * long * 0.1 + sx * wide, y + dy * long * 0.1 + sy * wide, x + dx * long * 0.7 + sx * wide * 0.7, y + dy * long * 0.7 + sy * wide * 0.7, x + dx * long, y + dy * long);
      g.bezierCurveTo(x + dx * long * 0.7 - sx * wide * 0.7, y + dy * long * 0.7 - sy * wide * 0.7, x + dx * long * 0.1 - sx * wide, y + dy * long * 0.1 - sy * wide, x, y);
      g.fill();
    }
    g.strokeStyle = rgb(stem); g.lineWidth = 5;
    g.beginPath(); g.moveTo(X(h), h);
    for (let y = h; y >= h * 0.02; y -= 8) g.lineTo(X(y), y);
    g.stroke();
    return [58, 124, 44];
  },
  litter(g: Ctx, w: number, _h: number, r: Random): Rgb {
    const tones: readonly Rgb[] = [[98, 62, 32], [134, 100, 40], [108, 46, 28], [80, 84, 36]], half = w / 2;
    for (let q = 0; q < 4; q++) {
      const ox = (q % 2) * half, oy = Math.floor(q / 2) * half, tone = tones[q] as Rgb;
      for (let i = 0; i < (q === 3 ? 2 : 1); i++) {
        g.save();
        g.translate(ox + half * (q === 3 ? 0.32 + 0.36 * i : 0.5), oy + half * (q === 3 ? 0.4 + 0.2 * i : 0.5)); g.rotate(r() * 6.28);
        const long = half * (q === 3 ? 0.26 : 0.4), wide = long * range(r, 0.42, 0.62);
        g.fillStyle = rgb(shade(tone, range(r, 0.85, 1.15)));
        g.beginPath(); g.moveTo(0, long);
        g.bezierCurveTo(wide * 1.25, long * 0.5, wide * 0.9, -long * 0.6, 0, -long);
        g.bezierCurveTo(-wide * 0.9, -long * 0.6, -wide * 1.25, long * 0.5, 0, long);
        g.fill();
        g.strokeStyle = rgb(shade(tone, 0.55)); g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, long * 1.12); g.lineTo(0, -long * 0.9); g.stroke();
        g.lineWidth = 1.5;
        for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, long * (0.7 - 0.3 * k)); g.lineTo(s * wide * 0.7, long * (0.45 - 0.3 * k)); g.stroke(); }
        g.restore();
      }
    }
    return [120, 82, 36];
  },
};
