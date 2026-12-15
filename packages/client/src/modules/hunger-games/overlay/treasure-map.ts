import type { HexRole } from "../board/geometry.ts";

/**
 * The arena minimap's picture: the board drawn as an old treasure map, as one SVG string. It is drawn once per
 * board and size; the minimap puts the camera on top (minimap.ts).
 *
 * Parchment with a paper grain; each sector in a watercolour wash with its own ink drawing, chosen by the sector's
 * look (`kind`) and each hex's ring (`role`):
 *   forest     pines, and a brook down from the rim       mountains  snowy peaks, scree
 *   lagoon     sinter terraces, a hot pool, steam, cracks  jungle     round canopies, a creek, puddles
 *   ruins      arches, a tower, a wall, tumbled blocks     pond       the pond, willows, rushes
 * the inner ring as Capitol paving flecked with its sector's creep, the Cornucopia as a gold horn, a compass rose
 * and a ruled border. Everything is placed from the cells themselves, with a fixed seed: the same board draws the
 * same map. A look it doesn't know gets its wash and nothing else.
 */

/** One hex as the map draws it. */
export interface MapHex {
  readonly key: string;
  /** Board coordinates (x east, z south). */
  readonly centre: readonly [number, number];
  /** The sector's look (`forest`, `mountains`…), or null for the Cornucopia. */
  readonly kind: string | null;
  readonly role: HexRole;
  /** The sector it belongs to, or "C" for the Cornucopia. */
  readonly group: string;
}

/** Where the board sits in a square picture of `px` pixels: the map and the camera on it share this. */
export interface MapFit {
  readonly px: number;
  /** A hex's circumradius, in pixels. */
  readonly r: number;
  toMap(x: number, z: number): readonly [number, number];
}

/** Fits a board of `hexes` (circumradius `size`) into a square of `px` pixels, with a thin margin. */
export function fitMap(hexes: readonly MapHex[], size: number, px: number): MapFit {
  const xs = hexes.map((c) => c.centre[0]);
  const zs = hexes.map((c) => c.centre[1]);
  const minX = Math.min(...xs) - size, maxX = Math.max(...xs) + size;
  const minZ = Math.min(...zs) - size * 0.87, maxZ = Math.max(...zs) + size * 0.87;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const pad = px * 0.045;
  const k = (px - 2 * pad) / span;
  const ox = (px - (maxX - minX) * k) / 2 - minX * k;
  const oz = (px - (maxZ - minZ) * k) / 2 - minZ * k;
  return { px, r: size * k, toMap: (x, z) => [ox + x * k, oz + z * k] };
}

type P = readonly [number, number];

const INK = "#3b2a1a";
const SEPIA = "#6b4a2b";
const WASH: Readonly<Record<string, string>> = { forest: "#6f8a4e", mountains: "#a39a8a", lagoon: "#d6c27a", jungle: "#4f7d4a", ruins: "#cbb27f", pond: "#86a66e" };
const CREEP: Readonly<Record<string, string>> = { forest: "#5f7f3e", mountains: "#8f9a7a", lagoon: "#efe6c4", jungle: "#3f6f3a", ruins: "#9c6a3a", pond: "#5f8a5a" };
const PLAIN_WASH = "#b9a97f";
const SEED = 7;

const f = (n: number): string => n.toFixed(1);

/** A small seeded random source (mulberry32): the same seed, the same map. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The SVG of the board as a treasure map, `px` pixels square. */
export function treasureMapSvg(hexes: readonly MapHex[], size: number, px: number): string {
  const fit = fitMap(hexes, size, px);
  const R = fit.r;
  const U = px / 440; // one unit of line weight at the design size
  const random = seeded(SEED);
  const uniform = (a: number, b: number): number => a + (b - a) * random();
  const at = (c: MapHex): P => fit.toMap(c.centre[0], c.centre[1]);
  const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const hexPts = (cx: number, cy: number, r: number): P[] =>
    Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos((Math.PI / 3) * i), cy - r * Math.sin((Math.PI / 3) * i)] as const);
  const poly = (pts: readonly P[]): string => pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");
  const inside = (x: number, y: number, cx: number, cy: number, r: number): boolean => {
    const dx = Math.abs(x - cx), dy = Math.abs(y - cy);
    return dy <= (r * Math.sqrt(3)) / 2 && dx <= r - dy / Math.sqrt(3);
  };
  /** Up to `n` points in a hex, `gap` apart, clear of `avoid` circles; back to front. */
  const scatter = (cx: number, cy: number, n: number, gap: number, inset = 0.78, avoid: readonly (readonly [number, number, number])[] = []): P[] => {
    const out: P[] = [];
    for (let tries = 0; out.length < n && tries < n * 60; tries++) {
      const x = cx + uniform(-R, R), y = cy + uniform(-R, R);
      if (!inside(x, y, cx, cy, R * inset)) continue;
      if (out.some(([a, b]) => Math.hypot(x - a, y - b) < gap)) continue;
      if (avoid.some(([a, b, r]) => Math.hypot(x - a, y - b) < r)) continue;
      out.push([x, y]);
    }
    return out.sort((a, b) => a[1] - b[1]);
  };
  const w = (n: number): string => (n * U).toFixed(2);

  // ---------- the glyphs, in ink ----------
  const pine = (x: number, y: number, s: number): string => {
    const t = s * uniform(0.85, 1.15);
    return `<path d="M${f(x)},${f(y - t * 1.25)} L${f(x + t * 0.55)},${f(y - t * 0.35)} L${f(x + t * 0.3)},${f(y - t * 0.35)} L${f(x + t * 0.7)},${f(y + t * 0.35)} L${f(x - t * 0.7)},${f(y + t * 0.35)} L${f(x - t * 0.3)},${f(y - t * 0.35)} L${f(x - t * 0.55)},${f(y - t * 0.35)} Z" fill="#40562f" stroke="${INK}" stroke-width="${w(0.7)}" stroke-linejoin="round"/><line x1="${f(x)}" y1="${f(y + t * 0.35)}" x2="${f(x)}" y2="${f(y + t * 0.6)}" stroke="${INK}" stroke-width="${w(0.8)}"/>`;
  };
  const canopy = (x: number, y: number, s: number): string => {
    const t = s * uniform(0.8, 1.2);
    const bumps = 7;
    let d = "";
    for (let i = 0; i <= bumps; i++) {
      const a = (2 * Math.PI * i) / bumps;
      const rr = t * (0.82 + 0.18 * (i % 2));
      const px = x + rr * Math.cos(a), py = y + rr * 0.8 * Math.sin(a);
      if (i === 0) d = `M${f(px)},${f(py)}`;
      else {
        const m = (2 * Math.PI * (i - 0.5)) / bumps;
        d += ` Q${f(x + t * 1.05 * Math.cos(m))},${f(y + t * 0.85 * Math.sin(m))} ${f(px)},${f(py)}`;
      }
    }
    return `<path d="${d} Z" fill="#2f5a34" stroke="${INK}" stroke-width="${w(0.7)}"/><path d="M${f(x - t * 0.3)},${f(y + t * 0.1)} q${f(t * 0.3)},${f(-t * 0.35)} ${f(t * 0.6)},0" fill="none" stroke="#1d3a22" stroke-width="${w(0.6)}"/>`;
  };
  const peak = (x: number, y: number, s: number, snow = true): string => {
    const t = s * uniform(0.9, 1.25);
    const wd = t * uniform(0.85, 1.1);
    const tx = x + uniform(-0.12, 0.12) * t, ty = y - t * 1.2;
    let out = `<path d="M${f(x - wd)},${f(y)} L${f(tx)},${f(ty)} L${f(x + wd)},${f(y)} Z" fill="#9a8c78" stroke="${INK}" stroke-width="${w(0.8)}" stroke-linejoin="round"/>`;
    for (let k = 1; k < 5; k++) {
      const q = k / 5;
      const ax = tx + (x + wd - tx) * q, ay = ty + (y - ty) * q;
      out += `<line x1="${f(ax)}" y1="${f(ay)}" x2="${f(ax - t * 0.18)}" y2="${f(ay + t * 0.32)}" stroke="${INK}" stroke-width="${w(0.55)}" opacity="0.8"/>`;
    }
    if (snow) {
      const sx = (q: number): number => tx + (x - wd - tx) * q;
      const ex = (q: number): number => tx + (x + wd - tx) * q;
      const sy = (q: number): number => ty + (y - ty) * q;
      out += `<path d="M${f(sx(0.38))},${f(sy(0.38))} L${f(tx)},${f(ty)} L${f(ex(0.38))},${f(sy(0.38))} L${f((tx + ex(0.38)) / 2)},${f(sy(0.3))} L${f(tx)},${f(sy(0.42))} L${f((tx + sx(0.38)) / 2)},${f(sy(0.3))} Z" fill="#f6f1e6" stroke="${INK}" stroke-width="${w(0.5)}" stroke-linejoin="round"/>`;
    }
    return out;
  };
  const rocks = (x: number, y: number, s: number): string => {
    let out = "";
    for (let i = 0; i < 3; i++) {
      const dx = uniform(-s, s), dy = uniform(-s * 0.5, s * 0.5), r = s * uniform(0.18, 0.32);
      out += `<ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="${f(r)}" ry="${f(r * 0.7)}" fill="#a89a84" stroke="${INK}" stroke-width="${w(0.5)}"/>`;
    }
    return out;
  };
  const tuft = (x: number, y: number, s: number, colour = SEPIA): string =>
    `<path d="M${f(x - s * 0.4)},${f(y)} q${f(s * 0.1)},${f(-s * 0.5)} ${f(s * 0.15)},${f(-s * 0.7)} M${f(x)},${f(y)} l0,${f(-s * 0.8)} M${f(x + s * 0.4)},${f(y)} q${f(-s * 0.1)},${f(-s * 0.5)} ${f(-s * 0.15)},${f(-s * 0.7)}" fill="none" stroke="${colour}" stroke-width="${w(0.6)}" stroke-linecap="round"/>`;
  const arch = (x: number, y: number, s: number): string => {
    const a = s * 1.1, h = s * 1.1;
    return `<path d="M${f(x - a)},${f(y)} L${f(x - a)},${f(y - h * 0.55)} A${f(a)},${f(a * 0.8)} 0 0 1 ${f(x + a)},${f(y - h * 0.55)} L${f(x + a)},${f(y)} L${f(x + a * 0.55)},${f(y)} L${f(x + a * 0.55)},${f(y - h * 0.5)} A${f(a * 0.55)},${f(a * 0.45)} 0 0 0 ${f(x - a * 0.55)},${f(y - h * 0.5)} L${f(x - a * 0.55)},${f(y)} Z" fill="#e9dcc0" stroke="${INK}" stroke-width="${w(1.0)}" stroke-linejoin="round"/>`;
  };
  const tower = (x: number, y: number, s: number): string => {
    const a = s * 0.55, h = s * 1.9, top = y - h;
    let merlons = "";
    for (let i = 0; i < 3; i++) merlons += `<rect x="${f(x - a + (i * a * 2) / 3)}" y="${f(top - s * 0.25)}" width="${f(a * 0.45)}" height="${f(s * 0.25)}" fill="#e9dcc0" stroke="${INK}" stroke-width="${w(0.5)}"/>`;
    return `<rect x="${f(x - a)}" y="${f(top)}" width="${f(a * 2)}" height="${f(h)}" fill="#e9dcc0" stroke="${INK}" stroke-width="${w(1.0)}"/>${merlons}<rect x="${f(x - a * 0.2)}" y="${f(top + h * 0.3)}" width="${f(a * 0.4)}" height="${f(h * 0.2)}" fill="${INK}"/>`;
  };
  const blocks = (x: number, y: number, s: number): string => {
    let out = "";
    for (let i = 0; i < 3; i++) {
      const dx = uniform(-s, s), dy = uniform(-s * 0.5, s * 0.5), b = s * uniform(0.3, 0.45), a = uniform(-25, 25);
      out += `<rect x="${f(x + dx - b / 2)}" y="${f(y + dy - b / 2)}" width="${f(b)}" height="${f(b * 0.75)}" transform="rotate(${a.toFixed(0)} ${f(x + dx)} ${f(y + dy)})" fill="#cdb995" stroke="${INK}" stroke-width="${w(0.5)}"/>`;
    }
    return out;
  };
  const willow = (x: number, y: number, s: number): string => {
    const t = s * uniform(0.9, 1.1);
    let out = `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(y - t)}" stroke="${INK}" stroke-width="${w(0.8)}"/><ellipse cx="${f(x)}" cy="${f(y - t * 0.95)}" rx="${f(t * 0.85)}" ry="${f(t * 0.55)}" fill="#5b7a4a" stroke="${INK}" stroke-width="${w(0.6)}"/>`;
    for (let k = -2; k <= 2; k++) out += `<path d="M${f(x + k * t * 0.3)},${f(y - t * 0.8)} q${f(k * t * 0.05)},${f(t * 0.45)} ${f(k * t * 0.08)},${f(t * 0.7)}" fill="none" stroke="#2e4526" stroke-width="${w(0.5)}"/>`;
    return out;
  };
  const rushes = (x: number, y: number, s: number): string => {
    let out = "";
    for (const k of [-1, 0, 1]) {
      out += `<line x1="${f(x + k * s * 0.3)}" y1="${f(y)}" x2="${f(x + k * s * 0.38)}" y2="${f(y - s * (1.1 - Math.abs(k) * 0.2))}" stroke="#4d5a2a" stroke-width="${w(0.6)}"/>`;
      out += `<ellipse cx="${f(x + k * s * 0.37)}" cy="${f(y - s * (0.95 - Math.abs(k) * 0.2))}" rx="${f(s * 0.09)}" ry="${f(s * 0.2)}" fill="${SEPIA}"/>`;
    }
    return out;
  };
  const steam = (x: number, y: number, s: number): string =>
    `<path d="M${f(x)},${f(y)} c${f(-s * 0.35)},${f(-s * 0.3)} ${f(s * 0.35)},${f(-s * 0.6)} 0,${f(-s * 0.95)} c${f(-s * 0.35)},${f(-s * 0.3)} ${f(s * 0.3)},${f(-s * 0.55)} ${f(s * 0.05)},${f(-s * 0.85)}" fill="none" stroke="#8a8170" stroke-width="${w(0.7)}" stroke-linecap="round" opacity="0.85"/>`;
  const cracks = (x: number, y: number, s: number): string => {
    let out = "";
    for (let i = 0; i < 2; i++) {
      let px = x + uniform(-s, s), py = y + uniform(-s * 0.6, s * 0.6);
      let d = `M${f(px)},${f(py)}`;
      for (let j = 0; j < 3; j++) {
        px += uniform(-s * 0.45, s * 0.45);
        py += uniform(-s * 0.35, s * 0.35);
        d += ` L${f(px)},${f(py)}`;
      }
      out += `<path d="${d}" fill="none" stroke="${SEPIA}" stroke-width="${w(0.5)}" opacity="0.8"/>`;
    }
    return out;
  };
  const stream = (points: readonly P[], width: number): string => {
    let d = `M${f(points[0]![0])},${f(points[0]![1])}`;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[i + 1]!;
      d += ` Q${f(ax)},${f(ay)} ${f((ax + bx) / 2)},${f((ay + by) / 2)}`;
    }
    const end = points[points.length - 1]!;
    d += ` T${f(end[0])},${f(end[1])}`;
    return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w(width + 1.4)}" stroke-linecap="round" opacity="0.55"/><path d="${d}" fill="none" stroke="#4f7f9a" stroke-width="${w(width)}" stroke-linecap="round"/>`;
  };
  const wobble = (a: P, b: P, n = 5, amp = 0.18): P[] => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const pts: P[] = [a];
    for (let i = 1; i < n; i++) {
      const q = i / n, o = uniform(-amp, amp) * L * (1 - Math.abs(q - 0.5));
      pts.push([a[0] + (b[0] - a[0]) * q + nx * o, a[1] + (b[1] - a[1]) * q + ny * o]);
    }
    pts.push(b);
    return pts;
  };
  const water = (x: number, y: number, rx: number, ry: number, fill: string, rot: number): string => {
    const tr = `transform="rotate(${rot} ${f(x)} ${f(y)})"`;
    let out = `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" stroke="${INK}" stroke-width="${w(1.0)}" ${tr}/>`;
    for (const q of [0.55, 0.78]) out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx * q)}" ry="${f(ry * q)}" fill="none" stroke="#2f5a72" stroke-width="${w(0.5)}" opacity="${(0.6 * q).toFixed(2)}" ${tr}/>`;
    return out;
  };

  // ---------- each sector's own places: its rings, its landmarks in order round the board ----------
  const byGroup = new Map<string, MapHex[]>();
  for (const c of hexes) if (c.kind) byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);
  const round = (c: MapHex): number => Math.atan2(c.centre[1], c.centre[0]);
  const sectorOf = (g: string) => {
    const cs = byGroup.get(g) ?? [];
    return {
      landmarks: cs.filter((c) => c.role === "landmark").sort((a, b) => round(a) - round(b)),
      middles: cs.filter((c) => c.role === "middle").sort((a, b) => round(a) - round(b)),
      inner: cs.find((c) => c.role === "inner"),
    };
  };

  const defs = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${(0.9 / U).toFixed(3)}" numOctaves="3" seed="4" result="n"/><feColorMatrix type="matrix" values="0 0 0 0 0.24  0 0 0 0 0.17  0 0 0 0 0.09  0 0 0 0.22 0" in="n"/></filter>`
    + `<filter id="blotch" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${(0.012 / U).toFixed(4)}" numOctaves="2" seed="11" result="n"/><feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.3  0 0 0 0 0.12  0 0 0 -1.1 0.62" in="n"/></filter>`
    + `<filter id="wash" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="${(0.05 / U).toFixed(3)}" numOctaves="2" seed="3" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="${f(5 * U)}" xChannelSelector="R" yChannelSelector="G"/></filter>`
    + `<radialGradient id="paper" cx="50%" cy="46%" r="72%"><stop offset="0" stop-color="#efe2c2"/><stop offset="0.65" stop-color="#e2cf9f"/><stop offset="1" stop-color="#b8975e"/></radialGradient>`
    + `<pattern id="paving" width="${f(5 * U)}" height="${f(5 * U)}" patternUnits="userSpaceOnUse"><rect width="${f(5 * U)}" height="${f(5 * U)}" fill="#d9cfbb"/><path d="M0,0 H${f(5 * U)} M0,0 V${f(5 * U)}" stroke="#a8977a" stroke-width="${w(0.45)}"/></pattern>`;

  const parts: string[] = [];
  // paper
  parts.push(`<rect width="${px}" height="${px}" fill="url(#paper)"/><rect width="${px}" height="${px}" filter="url(#blotch)"/>`);

  // the watercolour wash per sector; the inner ring paved, the Cornucopia's plaza gold
  let wash = "";
  for (const c of hexes) {
    const [cx, cy] = at(c);
    const pts = poly(hexPts(cx, cy, R * 1.01));
    if (c.kind && c.role !== "inner") wash += `<polygon points="${pts}" fill="${WASH[c.kind] ?? PLAIN_WASH}" opacity="0.62"/>`;
    else wash += `<polygon points="${pts}" fill="${c.kind ? "url(#paving)" : "#e2c56c"}" opacity="${c.kind ? 0.85 : 0.9}"/>`;
  }
  parts.push(`<g filter="url(#wash)">${wash}</g>`);

  // the creep on each inner hex, in its sector's colour, kept off the plaza
  const horn = hexes.find((c) => !c.kind);
  const plaza: P = horn ? at(horn) : [px / 2, px / 2];
  for (const c of hexes) {
    if (c.role !== "inner" || !c.kind) continue;
    const [cx, cy] = at(c);
    for (const [x, y] of scatter(cx, cy, 7, R * 0.16, 0.85)) {
      if (Math.hypot(x - plaza[0], y - plaza[1]) < R * 1.25) continue;
      parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(R * uniform(0.06, 0.12))}" fill="${CREEP[c.kind] ?? PLAIN_WASH}" opacity="0.7"/>`);
    }
  }

  // the hex grid in faint dotted ink; where sectors meet, and round the board, firm ink
  let grid = "";
  for (const c of hexes) {
    const [cx, cy] = at(c);
    grid += `<polygon points="${poly(hexPts(cx, cy, R))}" fill="none" stroke="${SEPIA}" stroke-width="${w(0.6)}" stroke-dasharray="${f(1.2 * U)} ${f(1.6 * U)}" opacity="0.75"/>`;
  }
  parts.push(grid);
  let edges = "";
  for (const c of hexes) {
    const pts = hexPts(...at(c), R);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (30 + 60 * i);
      const nx = c.centre[0] + size * Math.sqrt(3) * Math.cos(a), nz = c.centre[1] - size * Math.sqrt(3) * Math.sin(a);
      const nb = hexes.find((o) => Math.hypot(o.centre[0] - nx, o.centre[1] - nz) < size * 0.2);
      if (nb && nb.group === c.group) continue;
      const [ax, ay] = pts[i]!, [bx, by] = pts[(i + 1) % 6]!;
      edges += `<line x1="${f(ax)}" y1="${f(ay)}" x2="${f(bx)}" y2="${f(by)}" stroke="${INK}" stroke-width="${w(nb ? 1.1 : 1.8)}" stroke-linecap="round"/>`;
    }
  }
  parts.push(`<g filter="url(#wash)">${edges}</g>`);

  // the waters and streams first, so trees and stones stand over them
  const waters: string[] = [];
  const glyphs: string[] = [];
  const pools = new Map<string, P>();
  for (const g of byGroup.keys()) {
    const kind = byGroup.get(g)![0]!.kind!;
    const { landmarks: L, middles: Md, inner } = sectorOf(g);
    if (L.length < 3 || !Md.length || !inner) continue;
    const out = (c: MapHex, by: number): P => {
      const [x, y] = at(c), d = Math.hypot(x - plaza[0], y - plaza[1]) || 1;
      return [x + ((x - plaza[0]) / d) * R * by, y + ((y - plaza[1]) / d) * R * by];
    };
    if (kind === "forest") parts.push(stream(wobble(out(L[1]!, 0.35), lerp(at(Md[0]!), at(inner), 0.55), 6, 0.22), 1.5));
    if (kind === "jungle") parts.push(stream(wobble(lerp(at(L[0]!), at(Md[0]!), 0.2), lerp(at(L[2]!), at(Md[Md.length - 1]!), 0.25), 7, 0.25), 1.6));
    if (kind === "pond") {
      const p = lerp(at(L[0]!), at(L[1]!), 0.5);
      pools.set(g, p);
      waters.push(water(p[0], p[1], R * 0.78, R * 0.5, "#6f9fb2", -12));
    }
    if (kind === "lagoon") {
      const p = lerp(at(L[1]!), at(Md[0]!), 0.45);
      pools.set(g, p);
      waters.push(water(p[0], p[1], R * 0.55, R * 0.36, "#7fc0b4", 20));
    }
  }
  parts.push(`<g filter="url(#wash)">${waters.join("")}</g>`);

  // ---------- each hex's drawing ----------
  for (const c of hexes) {
    if (!c.kind || c.role === "inner") continue;
    const [cx, cy] = at(c);
    const s = R * 0.2;
    const landmark = c.role === "landmark";
    const pool = pools.get(c.group);
    switch (c.kind) {
      case "forest":
        for (const [x, y] of scatter(cx, cy, landmark ? 9 : 4, R * 0.3)) glyphs.push(pine(x, y, s * (landmark ? 1.05 : 0.9)));
        if (!landmark) for (const [x, y] of scatter(cx, cy, 3, R * 0.3)) glyphs.push(tuft(x, y, s * 0.7));
        break;
      case "mountains":
        if (landmark) for (const [x, y] of scatter(cx, cy + R * 0.15, 3, R * 0.5, 0.62)) glyphs.push(peak(x, y, s * 2.3));
        else {
          for (const [x, y] of scatter(cx, cy, 4, R * 0.32)) glyphs.push(rocks(x, y, s * 0.8));
          glyphs.push(peak(cx + R * 0.15, cy + R * 0.2, s * 1.3, false));
        }
        break;
      case "lagoon":
        if (landmark) {
          for (let k = 0; k < 4; k++) {
            const rr = R * (0.7 - k * 0.14), yy = cy + R * 0.35 - k * R * 0.1;
            glyphs.push(`<path d="M${f(cx - rr)},${f(yy)} q${f(rr * 0.25)},${f(-rr * 0.32)} ${f(rr)},${f(-rr * 0.34)} q${f(rr * 0.75)},${f(rr * 0.02)} ${f(rr)},${f(rr * 0.34)}" fill="#f6eed6" stroke="${SEPIA}" stroke-width="${w(0.9)}"/>`);
          }
          for (const [x, y] of scatter(cx, cy - R * 0.2, 2, R * 0.45, 0.6)) glyphs.push(steam(x, y, s * 1.4));
        } else {
          const away = pool ? [[pool[0], pool[1], R * 0.6] as const] : [];
          for (const [x, y] of scatter(cx, cy, 2, R * 0.4, 0.78, away)) glyphs.push(cracks(x, y, s * 1.6));
          for (const [x, y] of scatter(cx, cy, 2, R * 0.5, 0.78, away)) glyphs.push(steam(x, y, s * 1.2));
        }
        break;
      case "jungle":
        for (const [x, y] of scatter(cx, cy, landmark ? 9 : 4, R * 0.3)) glyphs.push(canopy(x, y, s * (landmark ? 1.0 : 0.85)));
        if (!landmark) for (const [x, y] of scatter(cx, cy, 2, R * 0.4)) glyphs.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * 0.7)}" ry="${f(s * 0.35)}" fill="#6b5a3a" opacity="0.55"/>`);
        break;
      case "ruins":
        if (landmark) {
          const first = sectorOf(c.group).landmarks[0]?.key === c.key;
          if (first) {
            glyphs.push(tower(cx - R * 0.2, cy + R * 0.35, s * 1.7));
            glyphs.push(arch(cx + R * 0.3, cy + R * 0.35, s * 1.3));
          } else {
            glyphs.push(arch(cx - R * 0.22, cy + R * 0.32, s * 1.5));
            glyphs.push(arch(cx + R * 0.3, cy + R * 0.12, s * 1.15));
          }
          for (const [x, y] of scatter(cx, cy - R * 0.25, 2, R * 0.4, 0.6)) glyphs.push(blocks(x, y, s * 1.2));
          const h = hexPts(cx, cy, R);
          const a = lerp(h[3]!, [cx, cy], 0.25), b = lerp(h[5]!, [cx, cy], 0.25);
          glyphs.push(`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${INK}" stroke-width="${w(2.2)}" stroke-dasharray="${f(3 * U)} ${f(1.2 * U)}" opacity="0.8"/>`);
        } else {
          for (const [x, y] of scatter(cx, cy, 2, R * 0.45)) glyphs.push(blocks(x, y, s * 0.9));
          for (const [x, y] of scatter(cx, cy, 4, R * 0.3)) glyphs.push(tuft(x, y, s * 0.7, "#9a7a2a"));
        }
        break;
      case "pond": {
        const away = (r: number) => (pool ? [[pool[0], pool[1], R * r] as const] : []);
        for (const [x, y] of scatter(cx, cy, landmark ? 3 : 2, R * 0.38, 0.78, away(0.95))) glyphs.push(willow(x, y, s * 1.1));
        for (const [x, y] of scatter(cx, cy, 3, R * 0.3, 0.78, away(0.85))) glyphs.push(landmark ? rushes(x, y, s * 0.9) : tuft(x, y, s * 0.7, "#4d6a2a"));
        break;
      }
    }
  }
  parts.push(glyphs.join(""));

  // the Cornucopia: a gold horn on its plaza
  if (horn) {
    const [hx, hy] = plaza, h = R * 0.55;
    let ribs = "";
    for (let k = 0; k < 4; k++) ribs += `<path d="M${f(h * (-0.55 + k * 0.32))},${f(-h * (0.33 - k * 0.02))} q${f(h * 0.08)},${f(h * 0.35)} 0,${f(h * 0.68)}" fill="none" stroke="#8a5a14" stroke-width="${w(0.7)}"/>`;
    parts.push(`<g transform="translate(${f(hx)},${f(hy)}) rotate(-18)"><path d="M${f(-h * 0.9)},${f(-h * 0.05)} C${f(-h * 0.4)},${f(-h * 0.7)} ${f(h * 0.5)},${f(-h * 0.55)} ${f(h * 0.75)},${f(-h * 0.42)} L${f(h * 0.8)},${f(h * 0.42)} C${f(h * 0.45)},${f(h * 0.35)} ${f(-h * 0.35)},${f(h * 0.45)} ${f(-h * 0.9)},${f(-h * 0.05)} Z" fill="#d9a93a" stroke="${INK}" stroke-width="${w(1.0)}" stroke-linejoin="round"/><ellipse cx="${f(h * 0.78)}" cy="0" rx="${f(h * 0.16)}" ry="${f(h * 0.44)}" fill="#4a2f12" stroke="${INK}" stroke-width="${w(0.9)}"/>${ribs}</g>`);
  }

  // a compass rose in the top-left corner, red to the north
  const rx = px * 0.085, ry = px * 0.1, rr = px * 0.052;
  let rose = `<circle cx="${f(rx)}" cy="${f(ry)}" r="${f(rr * 0.62)}" fill="none" stroke="${INK}" stroke-width="${w(0.6)}"/>`;
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i - Math.PI / 2;
    const L = i % 2 === 0 ? rr : rr * 0.55, half = rr * 0.16;
    const tip: P = [rx + L * Math.cos(a), ry + L * Math.sin(a)];
    const left: P = [rx + half * Math.cos(a - Math.PI / 2), ry + half * Math.sin(a - Math.PI / 2)];
    const right: P = [rx + half * Math.cos(a + Math.PI / 2), ry + half * Math.sin(a + Math.PI / 2)];
    const fill = i === 0 ? "#8b1d1d" : i % 2 === 0 ? INK : "#efe2c2";
    rose += `<polygon points="${poly([left, tip, right, [rx, ry]])}" fill="${fill}" stroke="${INK}" stroke-width="${w(0.5)}"/>`;
  }
  rose += `<text x="${f(rx)}" y="${f(ry - rr - 2 * U)}" text-anchor="middle" font-family="Georgia, serif" font-weight="600" font-size="${f(10 * U)}" fill="${INK}">N</text>`;
  parts.push(rose);

  // the ruled border, the paper's grain over everything, and the dark edge of the square
  const b1 = 5 * U, b2 = 8.5 * U;
  parts.push(`<rect x="${f(b1)}" y="${f(b1)}" width="${f(px - 2 * b1)}" height="${f(px - 2 * b1)}" fill="none" stroke="${INK}" stroke-width="${w(1.6)}"/>`);
  parts.push(`<rect x="${f(b2)}" y="${f(b2)}" width="${f(px - 2 * b2)}" height="${f(px - 2 * b2)}" fill="none" stroke="${INK}" stroke-width="${w(0.6)}"/>`);
  parts.push(`<rect width="${px}" height="${px}" filter="url(#grain)"/>`);
  parts.push(`<rect x="0.5" y="0.5" width="${px - 1}" height="${px - 1}" fill="none" stroke="#2a2018" stroke-width="${w(1.2)}"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}"><defs>${defs}</defs>${parts.join("")}</svg>`;
}
