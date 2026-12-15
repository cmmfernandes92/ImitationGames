import { range, type Random } from "../rng.ts";
import type { Ctx, Rgb } from "./canvas.ts";
import { JUNGLE_LEAF_PAINTERS, mixc, mottle, rgb, shade, veins } from "./jungle-atlas-leaves.ts";

/** Layout, non-leaf tile painters (pitcher skin/lid, rafflesia petal, thickets), and combined painter table for `jungle-atlas.ts`. */
export { rgb };

/** UV rectangle on a texture sheet: `[u0, v0, u1, v1]` with `v` increasing upward. */
export type TileRect = readonly [number, number, number, number];

/** Side of the jungle atlas in pixels. */
export const JUNGLE_SIZE = 2048;

/** Pixel rectangles `[x, y, w, h]` from top-left for each tile in the jungle atlas. */
export const JUNGLE_AT = {
  ear: [0, 0, 512, 512], monstera: [512, 0, 512, 512], umbrella: [1024, 0, 512, 512], spray: [1536, 0, 512, 512],
  petal: [0, 512, 512, 512], litter: [512, 512, 512, 512], paddle: [1024, 512, 256, 512], frond: [1280, 512, 256, 512],
  skin: [1536, 512, 256, 512], blade: [1792, 512, 128, 512], vine: [1920, 512, 128, 512],
  caladium: [0, 1024, 512, 512], lid: [512, 1024, 256, 256], plain: [768, 1024, 64, 64],
  thicketA: [1024, 1024, 512, 1024], thicketB: [1536, 1024, 512, 1024],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Tile names on the jungle atlas. */
export type JungleTileName = keyof typeof JUNGLE_AT;
/** UV tile map for the jungle atlas. */
export type JungleTiles = Record<JungleTileName, TileRect>;

/** Tiles with opaque full-bleed fill (no cut-out alpha edge). */
export const JUNGLE_SOLID: ReadonlySet<JungleTileName> = new Set<JungleTileName>(["skin", "petal", "plain"]);

function paintThicket(g: Ctx, w: number, h: number, r: Random): Rgb {
  const far: Rgb = [116, 142, 106], mid: Rgb = [74, 124, 66], near: Rgb = [46, 98, 50], dark: Rgb = [26, 66, 36], bark: Rgb = [98, 94, 76];
  g.lineCap = "round";
  const leafBlob = (x: number, y: number, a: number, b: number, tone: Rgb): void => { g.fillStyle = rgb(tone); g.beginPath(); g.ellipse(x, y, a, b, range(r, -1.2, 1.2), 0, 6.2832); g.fill(); };
  for (let i = 0; i < 6; i++) {
    const x = w * (0.16 + 0.68 * (i + r() * 0.8) / 6), top = h * range(r, 0.05, 0.3), lean = w * range(r, -0.07, 0.07);
    g.strokeStyle = rgb(shade(bark, range(r, 0.85, 1.1))); g.lineWidth = w * range(r, 0.025, 0.05);
    g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, h * 0.5, x + lean, top); g.stroke();
    for (let b = 0; b < 4; b++) {
      const y = top + h * range(r, 0, 0.14), s = b % 2 ? -1 : 1, out = w * range(r, 0.1, 0.24), up = h * range(r, 0, 0.07);
      g.lineWidth = w * 0.013;
      g.beginPath(); g.moveTo(x + lean, y); g.quadraticCurveTo(x + lean + s * out * 0.5, y - up * 0.3, x + lean + s * out, y - up); g.stroke();
      for (let k = 0; k < 15; k++) leafBlob(Math.min(w * 0.9, Math.max(w * 0.1, x + lean + s * out * range(r, 0.2, 1.3))), y - up + h * range(r, -0.04, 0.035), w * range(r, 0.04, 0.085), h * range(r, 0.01, 0.024), shade(mixc(far, mid, r() * 0.7), range(r, 0.85, 1.12)));
    }
    for (let k = 0; k < 22; k++) leafBlob(Math.min(w * 0.9, Math.max(w * 0.1, x + lean + w * range(r, -0.16, 0.16))), top + h * range(r, -0.035, 0.07), w * range(r, 0.04, 0.09), h * range(r, 0.012, 0.026), shade(mixc(far, mid, r() * 0.6), range(r, 0.85, 1.12)));
  }
  for (let i = 0; i < 12; i++) {
    const x = w * range(r, 0.12, 0.88), y0 = h * range(r, 0.1, 0.32), long = h * range(r, 0.12, 0.34);
    g.strokeStyle = rgb(shade(near, range(r, 0.85, 1.1))); g.lineWidth = w * 0.008;
    g.beginPath(); g.moveTo(x, y0); g.bezierCurveTo(x + w * 0.02, y0 + long * 0.4, x - w * 0.02, y0 + long * 0.7, x, y0 + long); g.stroke();
    for (let k = 0; k < 9; k++) leafBlob(x + w * range(r, -0.018, 0.018), y0 + long * (k / 9), w * 0.016, h * 0.007, shade(near, range(r, 0.9, 1.2)));
  }
  g.fillStyle = rgb(near);
  g.beginPath(); g.moveTo(w * 0.1, h + 4);
  for (let k = 0; k <= 10; k++) g.lineTo(w * (0.1 + range(r, -0.035, 0.035)), h * (1 - 0.56 * (k / 10)));
  for (let k = 0; k <= 16; k++) g.lineTo(w * (0.1 + 0.8 * (k / 16)), h * (0.44 + range(r, -0.06, 0.06)));
  for (let k = 10; k >= 0; k--) g.lineTo(w * (0.9 + range(r, -0.035, 0.035)), h * (1 - 0.56 * (k / 10)));
  g.lineTo(w * 0.9, h + 4); g.closePath(); g.fill();
  for (let i = 0; i < 1100; i++) {
    const up = Math.pow(r(), 1.4) * 0.74, y = h * (1 - up), big = w * range(r, 0.03, 0.075) * (1 - 0.35 * up);
    leafBlob(w * range(r, 0.085, 0.915), y, big, big * range(r, 0.3, 0.5), shade(mixc(mid, r() < 0.5 ? near : dark, (1 - up) * r()), range(r, 0.8, 1.16)));
  }
  for (let i = 0; i < 10; i++) {
    const x = w * range(r, 0.2, 0.8), y = h * range(r, 0.36, 0.8), long = w * range(r, 0.16, 0.3), a = -Math.PI / 2 + range(r, -0.9, 0.9), tone = shade(mixc(mid, [96, 150, 60], r()), range(r, 0.85, 1.1));
    const dx = Math.cos(a), dy = Math.sin(a), sx = -dy, sy = dx, wide = long * (r() < 0.5 ? 0.42 : 0.2);
    g.fillStyle = rgb(tone);
    g.beginPath(); g.moveTo(x, y);
    g.bezierCurveTo(x + dx * long * 0.1 + sx * wide, y + dy * long * 0.1 + sy * wide, x + dx * long * 0.7 + sx * wide * 0.8, y + dy * long * 0.7 + sy * wide * 0.8, x + dx * long, y + dy * long);
    g.bezierCurveTo(x + dx * long * 0.7 - sx * wide * 0.8, y + dy * long * 0.7 - sy * wide * 0.8, x + dx * long * 0.1 - sx * wide, y + dy * long * 0.1 - sy * wide, x, y);
    g.fill();
    g.strokeStyle = rgb(shade(tone, 0.72)); g.lineWidth = w * 0.006;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * long * 0.92, y + dy * long * 0.92); g.stroke();
  }
  return mid;
}

type TilePainter = (g: Ctx, w: number, h: number, r: Random) => Rgb;

/** Painter for each tile on the jungle sheet; returns the matte colour drawn behind its cut edge. */
export const JUNGLE_PAINTERS: Record<JungleTileName, TilePainter> = {
  ...JUNGLE_LEAF_PAINTERS,
  skin(g, w, h, r) {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, rgb([166, 186, 84])); grad.addColorStop(0.3, rgb([226, 210, 116])); grad.addColorStop(0.62, rgb([232, 166, 96])); grad.addColorStop(1, rgb([206, 70, 52]));
    g.fillStyle = grad; g.fillRect(-4, -4, w + 8, h + 8);
    g.strokeStyle = rgb([176, 30, 44], 0.75); g.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const x = (i + 0.5) * (w / 10);
      g.lineWidth = range(r, 2.2, 4);
      g.beginPath(); g.moveTo(x, h); g.bezierCurveTo(x + range(r, -9, 9), h * 0.66, x + range(r, -9, 9), h * 0.33, x, 0); g.stroke();
      g.lineWidth = 1.6;
      for (let k = 0; k < 9; k++) { const y = h * range(r, 0.02, 0.9); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 20, y - range(r, 6, 22), x + w / 10, y - range(r, -8, 14)); g.stroke(); }
    }
    for (let i = 0; i < 230; i++) {
      const y = h * Math.pow(r(), 1.8), x = r() * w, a = w * range(r, 0.014, 0.05), b = a * range(r, 1.2, 2.4);
      g.fillStyle = rgb([range(r, 150, 196), range(r, 14, 40), range(r, 28, 50)], range(r, 0.6, 0.9));
      for (const dx of [-w, 0, w]) { g.beginPath(); g.ellipse(x + dx, y, a, b, range(r, -0.3, 0.3), 0, 6.2832); g.fill(); }
    }
    return [216, 150, 90];
  },
  lid(g, w, h, r) {
    const outline = (): void => { g.beginPath(); g.moveTo(w / 2, h * 0.97); g.bezierCurveTo(w * 0.02, h * 0.82, w * 0.06, h * 0.14, w / 2, h * 0.03); g.bezierCurveTo(w * 0.94, h * 0.14, w * 0.98, h * 0.82, w / 2, h * 0.97); g.closePath(); };
    g.save(); outline(); g.clip();
    g.fillStyle = rgb([208, 170, 92]); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = rgb([range(r, 130, 180), range(r, 12, 36), range(r, 24, 46)], range(r, 0.6, 0.9)); g.beginPath(); g.ellipse(r() * w, r() * h, w * range(r, 0.02, 0.06), w * range(r, 0.03, 0.09), r() * 3, 0, 6.2832); g.fill(); }
    veins(g, w, h, r, { rootY: 0.97, tipY: 0.06, pairs: 5, reach: 0.4, color: [150, 20, 40], lobes: false, fine: false, wide: 0.014 });
    g.strokeStyle = rgb([140, 20, 36]); g.lineWidth = w * 0.05; outline(); g.stroke();
    g.restore();
    return [180, 90, 60];
  },
  petal(g, w, h, r) {
    const grad = g.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.75);
    grad.addColorStop(0, rgb([206, 58, 24])); grad.addColorStop(0.6, rgb([168, 30, 18])); grad.addColorStop(1, rgb([118, 16, 14]));
    g.fillStyle = grad; g.fillRect(-4, -4, w + 8, h + 8);
    mottle(g, w, h, r, [[226, 84, 30], [104, 12, 12]], 60, 0.12);
    const taken: [number, number, number][] = [];
    for (let i = 0, tries = 0; i < 230 && tries < 6000; tries++) {
      const x = r() * w, y = r() * h, a = w * range(r, 0.012, 0.045) * (r() < 0.15 ? 1.5 : 1);
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - y) < (t[2] + a) * 1.25)) continue;
      taken.push([x, y, a]); i++;
      const b = a * range(r, 0.65, 1), turn = r() * 3.14;
      g.fillStyle = rgb([92, 10, 10], 0.7); g.beginPath(); g.ellipse(x + a * 0.14, y + a * 0.18, a * 1.12, b * 1.12, turn, 0, 6.2832); g.fill();
      g.fillStyle = rgb([range(r, 232, 250), range(r, 176, 214), range(r, 140, 176)]); g.beginPath(); g.ellipse(x, y, a, b, turn, 0, 6.2832); g.fill();
      g.fillStyle = rgb([255, 236, 214], 0.75); g.beginPath(); g.ellipse(x - a * 0.2, y - b * 0.25, a * 0.45, b * 0.4, turn, 0, 6.2832); g.fill();
    }
    return [170, 40, 24];
  },
  plain(g, w, h) { g.fillStyle = "#fff"; g.fillRect(-4, -4, w + 8, h + 8); return [255, 255, 255]; },
  thicketA: paintThicket,
  thicketB: paintThicket,
};
