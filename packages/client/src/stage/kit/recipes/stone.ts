import type * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, finish, surface, type Ctx, type Rgb } from "./canvas.ts";

/** A texture's three maps: colour, height (for bump) and roughness. */
export interface StoneMaps { readonly map: THREE.CanvasTexture; readonly bump: THREE.CanvasTexture; readonly rough: THREE.CanvasTexture }

/* ------------------------------------------------------------------ *
 * Rough-hewn stone (a house's walls). Colour, height and roughness are
 * drawn together so they line up: use them as map / bumpMap /
 * roughnessMap. `joints: true` lays coursed blocks with sunken mortar
 * and worn arrises; false is one unjointed hewn face (beams, jambs).
 * `gloss` polishes block centres smooth, as on a worn floor.
 * `grain` (radians) lines the tool marks up along one direction; `streaks` adds
 * long faint scratches along it, and `pits` small dark pores, for weathered slabs.
 * Seeded, unlike the textures above: the house should not change between loads.
 * ------------------------------------------------------------------ */
function paintHewnStone({ size = 1024, rows = 6, joints = true, tint = [92, 84, 76], spread = 16, seed = 1, gloss = false, gap = 7, grain = null, streaks = 0, pits = 0 }: {
  size?: number; rows?: number; joints?: boolean; tint?: Rgb; spread?: number; seed?: number; gloss?: boolean; gap?: number; grain?: number | null; streaks?: number; pits?: number;
} = {}): StoneMaps {
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const C = surface(size), H = surface(size), R = surface(size);
  const rgb = (c: readonly number[], k = 1): string => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;
  const grey = (v: number, a = 1): string => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

  // mortar / base
  C.x.fillStyle = joints ? rgb(tint, 0.38) : rgb(tint);
  C.x.fillRect(0, 0, size, size);
  H.x.fillStyle = grey(joints ? 50 : 150);
  H.x.fillRect(0, 0, size, size);
  R.x.fillStyle = grey(joints ? 250 : gloss ? 150 : 220);
  R.x.fillRect(0, 0, size, size);

  /** Chisel marks: short parallel strokes at one angle, in colour and height. */
  function chisel(ctx: Ctx, x: number, y: number, w: number, h: number, n: number, a: number, colour: boolean): void {
    for (let i = 0; i < n; i++) {
      const px = x + r() * w, py = y + r() * h, l = 6 + r() * 22;
      const light = r() > 0.5;
      ctx.strokeStyle = colour ? (light ? 'rgba(255,240,220,0.05)' : 'rgba(0,0,0,0.09)') : grey(light ? 255 : 0, 0.11);
      ctx.lineWidth = 1 + r() * 2.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  function blotch(ctx: Ctx, x: number, y: number, rad: number, col: string): void {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, col);
    g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  /** A crack: a jittered walk, dark in colour, sunk in height. */
  function crack(x: number, y: number, len: number): void {
    let a = r() * Math.PI * 2;
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < len; i++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * 9; y += Math.sin(a) * 9;
      pts.push([x, y]);
    }
    for (const [ctx, style, w] of [[C.x, 'rgba(0,0,0,0.45)', 1.6], [H.x, grey(0, 0.6), 2.4], [R.x, grey(255, 0.6), 2.4]] as [Ctx, string, number][]) {
      ctx.strokeStyle = style; ctx.lineWidth = w;
      ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
    }
  }

  function block(x: number, y: number, w: number, h: number): void {
    const k = 1 + (r() - 0.5) * spread / 60;
    const hue = [(r() - 0.5) * 8, (r() - 0.5) * 5, (r() - 0.5) * 6];
    const col = tint.map((v, i) => (v + at(hue, i)) * k);
    const base = 150 + (r() - 0.5) * 40;
    const ang = grain === null ? r() * Math.PI : grain + (r() - 0.5) * 0.3;
    for (const ox of [0, -size, size]) for (const oy of [0, -size, size]) {
      const bx = x + ox, by = y + oy;
      if (bx > size || by > size || bx + w < 0 || by + h < 0) continue;
      for (const ctx of [C.x, H.x, R.x]) { ctx.save(); ctx.beginPath(); ctx.rect(bx, by, w, h); ctx.clip(); }
      C.x.fillStyle = rgb(col); C.x.fillRect(bx, by, w, h);
      H.x.fillStyle = grey(base); H.x.fillRect(bx, by, w, h);
      R.x.fillStyle = grey(gloss ? 120 + r() * 60 : 200 + r() * 40); R.x.fillRect(bx, by, w, h);
      // weathering inside the block
      for (let i = 0; i < 5; i++) {
        blotch(C.x, bx + r() * w, by + r() * h, 20 + r() * 70, r() > 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,235,210,0.06)');
        blotch(H.x, bx + r() * w, by + r() * h, 20 + r() * 60, grey(r() > 0.5 ? 0 : 255, 0.12));
      }
      if (gloss) blotch(R.x, bx + w / 2, by + h / 2, Math.max(w, h) * 0.6, grey(40, 0.6));   // worn smooth where feet go
      chisel(C.x, bx, by, w, h, (w * h) / 900, ang, true);
      chisel(H.x, bx, by, w, h, (w * h) / 700, ang, false);
      // worn arris: height and colour fall off toward the joint
      for (let i = 0; i < 6; i++) {
        H.x.strokeStyle = grey(base - (6 - i) * 16); H.x.lineWidth = 3;
        H.x.strokeRect(bx + i * 2.5, by + i * 2.5, w - i * 5, h - i * 5);
        C.x.strokeStyle = `rgba(0,0,0,${0.07 * (6 - i) / 6})`; C.x.lineWidth = 3;
        C.x.strokeRect(bx + i * 2.5, by + i * 2.5, w - i * 5, h - i * 5);
      }
      for (const ctx of [C.x, H.x, R.x]) ctx.restore();
    }
    // chipped corners
    for (let i = 0; i < 2; i++) {
      const cx = x + (r() > 0.5 ? 0 : w), cy = y + (r() > 0.5 ? 0 : h), cr = 6 + r() * 14;
      C.x.fillStyle = rgb(tint, 0.45); H.x.fillStyle = grey(60);
      for (const ctx of [C.x, H.x]) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + (r() - 0.5) * cr * 2, cy + (r() - 0.5) * cr * 2); ctx.lineTo(cx + (r() - 0.5) * cr * 2, cy + (r() - 0.5) * cr * 2); ctx.fill(); }
    }
  }

  if (joints) {
    const hs = Array.from({ length: rows }, () => 0.7 + r() * 0.6);
    const sum = hs.reduce((a, b) => a + b, 0);
    let y = 0;
    for (const hk of hs) {
      const h = (hk / sum) * size;
      let x = r() * size;
      const end = x + size;
      while (x < end - 1) {
        let w = size * (0.16 + r() * 0.24);
        if (end - x - w < size * 0.1) w = end - x;
        block(x % size + gap / 2, y + gap / 2, w - gap, h - gap);
        x += w;
      }
      y += h;
    }
  } else {
    block(-gap, -gap, size + gap * 2, size + gap * 2);   // one face, no joints (the arris lands off-canvas)
    // weathering across the whole face: dusty pale patches, damp dark stains, wrapped to tile
    for (let i = 0; i < 70; i++) {
      const px = r() * size, py = r() * size, rad = 20 + r() * 150, dark = r() > 0.45;
      for (const ox of [0, -size, size]) for (const oy of [0, -size, size]) {
        blotch(C.x, px + ox, py + oy, rad, dark ? 'rgba(0,0,0,0.2)' : 'rgba(225,215,200,0.09)');
        blotch(H.x, px + ox, py + oy, rad * 0.7, grey(dark ? 0 : 255, 0.07));
        blotch(R.x, px + ox, py + oy, rad, grey(dark ? 200 : 255, 0.1));
      }
    }
  }
  for (let i = 0; i < (joints ? 5 : 9); i++) crack(r() * size, r() * size, 6 + r() * 18);
  // long faint scratches along the grain, wrapped so the tile still repeats
  const ga = grain ?? Math.PI / 2;
  for (let i = 0; i < streaks; i++) {
    const px = r() * size, py = r() * size, l = size * (0.05 + r() * 0.3), a = ga + (r() - 0.5) * 0.06;
    const light = r() > 0.6;
    for (const [ctx, style] of [[C.x, light ? 'rgba(255,240,225,0.05)' : 'rgba(0,0,0,0.08)'], [H.x, grey(light ? 255 : 0, 0.1)]] as [Ctx, string][]) {
      ctx.strokeStyle = style; ctx.lineWidth = 0.8 + r() * 1.6;
      for (const oy of [0, -size, size]) {
        ctx.beginPath(); ctx.moveTo(px, py + oy); ctx.lineTo(px + Math.cos(a) * l, py + oy + Math.sin(a) * l); ctx.stroke();
      }
    }
  }
  // pores: small dark pits, a pale rim on one side
  for (let i = 0; i < pits; i++) {
    const px = r() * size, py = r() * size, pr = 0.5 + r() * r() * 1.8;   // mostly pinpricks, the odd larger pore
    C.x.fillStyle = 'rgba(0,0,0,0.22)'; C.x.beginPath(); C.x.arc(px, py, pr, 0, Math.PI * 2); C.x.fill();
    H.x.fillStyle = grey(0, 0.35); H.x.beginPath(); H.x.arc(px, py, pr, 0, Math.PI * 2); H.x.fill();
    H.x.fillStyle = grey(255, 0.15); H.x.beginPath(); H.x.arc(px - pr * 0.6, py - pr * 0.6, pr * 0.6, 0, Math.PI * 2); H.x.fill();
  }
  // grit: small pocks and knobs at several sizes, so the face is rough rock, not plaster
  if (streaks) {
    for (let i = 0; i < 2600; i++) {
      const px = r() * size, py = r() * size, rad = 2 + r() * r() * 16, up = r() > 0.5;
      blotch(H.x, px, py, rad, grey(up ? 255 : 0, 0.16));
      if (r() < 0.6) blotch(C.x, px, py, rad, up ? 'rgba(230,220,205,0.07)' : 'rgba(0,0,0,0.1)');
    }
  }
  // dust and lichen-fine flecks, gathered in drifts so the face reads weathered, not noisy
  if (streaks) {
    for (let i = 0; i < 60; i++) {
      const cx = r() * size, cy = r() * size, rad = 20 + r() * 90, n = 40 + r() * 160, light = r() > 0.4;
      C.x.fillStyle = light ? 'rgba(210,200,185,0.12)' : 'rgba(0,0,0,0.16)';
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, d = rad * Math.sqrt(r());
        C.x.fillRect((cx + Math.cos(a) * d + size) % size, (cy + Math.sin(a) * d + size) % size, 1 + r() * 1.5, 1 + r() * 1.5);
      }
    }
  }
  // fine grain over everything
  for (let i = 0; i < size * size * 0.05; i++) {
    const v = r() > 0.5 ? 255 : 0;
    C.x.fillStyle = `rgba(${v},${v},${v},0.05)`; C.x.fillRect(r() * size, r() * size, 1.6, 1.6);
    H.x.fillStyle = grey(v, 0.08); H.x.fillRect(r() * size, r() * size, 1.6, 1.6);
  }
  return { map: finish(C.c), bump: finish(H.c, { srgb: false }), rough: finish(R.c, { srgb: false }) };
}

/** Hammered metal: overlapping shallow dents. Height (for bumpMap) only. */
function paintHammered({ size = 512, seed = 5 } = {}) {
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const { c, x } = surface(size);
  x.fillStyle = '#808080';
  x.fillRect(0, 0, size, size);
  for (let i = 0; i < 700; i++) {
    const px = r() * size, py = r() * size, rad = 6 + r() * 18;
    for (const ox of [0, -size, size]) for (const oy of [0, -size, size]) {
      const g = x.createRadialGradient(px + ox - rad * 0.3, py + oy - rad * 0.3, 0, px + ox, py + oy, rad);
      g.addColorStop(0, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.8, 'rgba(0,0,0,0.05)');
      g.addColorStop(1, 'rgba(255,255,255,0.12)');
      x.fillStyle = g;
      x.beginPath(); x.arc(px + ox, py + oy, rad, 0, Math.PI * 2); x.fill();
    }
  }
  return finish(c, { srgb: false });
}

/* ------------------------------------------------------------------ *
 * Weathered stone, per pixel: tileable fractal value noise rather than
 * canvas blotches, so the face reads as rock — broad tonal patches,
 * mottling, grit, a grain of fine streaks, pores, and pale dust settled
 * in the raised parts. Colour, height and roughness come out of the
 * same fields, so they agree. `grain` is the streak direction: 'v' or 'h'.
 * ------------------------------------------------------------------ */
function paintWeatheredStone({ size = 512, tint = [74, 70, 65], seed = 1, grain = 'v', contrast = 1, dust = 1, pits = 1 }: {
  size?: number; tint?: Rgb; seed?: number; grain?: 'v' | 'h'; contrast?: number; dust?: number; pits?: number;
} = {}): StoneMaps {
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  // periodic value noise: a random lattice per octave, wrapped so the tile repeats
  // nx × ny cells across the tile: unequal periods stretch the noise and still tile
  type Field = (x: number, y: number) => number;
  const octave = (nx: number, ny = nx): Field => {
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
  const broad = fbm([3, 6, 12]), mottle = fbm([16, 32]), grit = fbm([size / 8, size / 4]), fine = octave(size / 2);
  // streaks: noise squashed along the grain
  const [sA, sB]: [Field, Field] = grain === 'v' ? [octave(size / 4, 8), octave(size / 16, 4)] : [octave(8, size / 4), octave(4, size / 16)];
  const streak: Field = (x, y) => sA(x, y) * 0.7 + sB(x, y) * 0.3;
  const pore = octave(size / 8);   // 8 px cells: thresholded, they round into pores rather than lattice crosses

  const C = surface(size), H = surface(size), R = surface(size);
  const ci = C.x.createImageData(size, size), hi = H.x.createImageData(size, size), ri = R.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const b = broad(x, y), m = mottle(x, y), g = grit(x, y), f = fine(x, y), st = streak(x, y);
      const p = pore(x, y);
      const pit = pits * Math.max(0, (p - 0.82) / 0.18) ** 1.5;                // sparse pores
      const height = 0.42 * g + 0.22 * m + 0.16 * f + 0.2 * st - 0.5 * pit;
      // tone: broad light and dark patches, mottled; damp darkens the low parts
      let tone = 1 + contrast * (0.5 * (b - 0.5) + 0.32 * (m - 0.5) + 0.22 * (g - 0.5) + 0.1 * (st - 0.5)) - 0.55 * pit;
      // dust: pale, a touch warm, settled where the stone stands proud and the broad field is light
      const dz = dust * Math.max(0, (b - 0.45) * 1.6) * Math.max(0, (g - 0.48) * 3) * 0.55;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = at(tint, c) * tone + dz * at([196, 186, 172], c) * 0.35;
        ci.data[i + c] = Math.max(0, Math.min(255, v));
      }
      const hv = Math.max(0, Math.min(255, height * 255));
      hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv;
      const rv = Math.max(0, Math.min(255, (0.78 + 0.18 * (1 - g) + 0.1 * pit - 0.12 * (1 - b)) * 255));
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv;
      ci.data[i + 3] = hi.data[i + 3] = ri.data[i + 3] = 255;
    }
  }
  C.x.putImageData(ci, 0, 0); H.x.putImageData(hi, 0, 0); R.x.putImageData(ri, 0, 0);
  // a few fine hairline cracks, faint and broken, wrapped
  for (let k = 0; k < 6; k++) {
    let x = r() * size, y = r() * size, a = r() * Math.PI * 2;
    for (let i = 0; i < 30 + r() * 40; i++) {
      a += (r() - 0.5) * 0.8;
      const nx = x + Math.cos(a) * 5, ny = y + Math.sin(a) * 5;
      if (r() > 0.15) {
        for (const [ctx, style] of [[C.x, 'rgba(0,0,0,0.3)'], [H.x, 'rgba(0,0,0,0.45)']] as [Ctx, string][]) {
          ctx.strokeStyle = style; ctx.lineWidth = 0.7 + r() * 0.8;
          ctx.beginPath(); ctx.moveTo((x + size) % size, (y + size) % size); ctx.lineTo((x + size) % size + (nx - x), (y + size) % size + (ny - y)); ctx.stroke();
        }
      }
      x = nx; y = ny;
    }
  }
  return { map: finish(C.c), bump: finish(H.c, { srgb: false }), rough: finish(R.c, { srgb: false }) };
}

/* ------------------------------------------------------------------ *
 * Cobbled stone: a face set with small irregular stones, each its own
 * tone, thin dark joints between them.
 * A jittered lattice of `cells` × `cells` stones, wrapped so the tile
 * repeats; per pixel, the nearest stone and how far the next one is,
 * which gives the joint. Colour, height and roughness agree. Seeded.
 * ------------------------------------------------------------------ */
function paintCobbledStone({ size = 512, cells = 12, tint = [96, 80, 64], seed = 1, joint = 0.07, spread = 0.2, grit = 1 }: {
  size?: number; cells?: number; tint?: Rgb; seed?: number; joint?: number; spread?: number; grit?: number;
} = {}): StoneMaps {
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const n = cells, cell = size / n;
  // one stone per lattice cell: where it sits, how light it is, how warm
  const px = new Float32Array(n * n), py = new Float32Array(n * n), tone = new Float32Array(n * n), warm = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = 0.15 + r() * 0.7; py[i] = 0.15 + r() * 0.7; tone[i] = 1 + (r() - 0.5) * 2 * spread; warm[i] = (r() - 0.5) * 0.08; }
  // fine grain on every stone, wrapped
  const G = 64, lattice = Float32Array.from({ length: G * G }, r);
  const grain = (x: number, y: number): number => {
    const fx = (x / size) * G, fy = (y / size) * G, ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const x0 = ix % G, y0 = iy % G, x1 = (x0 + 1) % G, y1 = (y0 + 1) % G;
    const a = at(lattice, y0 * G + x0), b = at(lattice, y0 * G + x1), c = at(lattice, y1 * G + x0), d = at(lattice, y1 * G + x1);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };

  const C = surface(size), H = surface(size), R = surface(size);
  const ci = C.x.createImageData(size, size), hi = H.x.createImageData(size, size), ri = R.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x / cell, gy = y / cell, cx = Math.floor(gx), cy = Math.floor(gy);
      let d1 = 9, d2 = 9, id = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = ((cy + j + n) % n) * n + ((cx + i + n) % n);
          const d = Math.hypot(cx + i + at(px, k) - gx, cy + j + at(py, k) - gy);
          if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
        }
      }
      const edge = d2 - d1;                                   // 0 on the joint, growing into the stone
      let face = Math.min(1, edge / joint);
      face = face * face * (3 - 2 * face);
      const g = grain(x, y), f = r();
      const dome = Math.min(1, edge / 0.45);                  // each stone a little pillowed
      const k = (0.42 + 0.58 * face) * at(tone, id) * (1 + grit * (0.16 * (g - 0.5) + 0.08 * (f - 0.5)));
      const o = (y * size + x) * 4;
      ci.data[o] = Math.min(255, tint[0] * k * (1 + at(warm, id)));
      ci.data[o + 1] = Math.min(255, tint[1] * k);
      ci.data[o + 2] = Math.min(255, tint[2] * k * (1 - at(warm, id)));
      hi.data[o] = hi.data[o + 1] = hi.data[o + 2] = 255 * face * (0.55 + 0.25 * dome + 0.2 * g * grit);
      ri.data[o] = ri.data[o + 1] = ri.data[o + 2] = 255 * (0.98 - 0.16 * face * (0.5 + 0.5 * g));
      ci.data[o + 3] = hi.data[o + 3] = ri.data[o + 3] = 255;
    }
  }
  C.x.putImageData(ci, 0, 0); H.x.putImageData(hi, 0, 0); R.x.putImageData(ri, 0, 0);
  return { map: finish(C.c), bump: finish(H.c, { srgb: false }), rough: finish(R.c, { srgb: false }) };
}

/** Rough-hewn stone, as colour, height and roughness maps. */
export const hewnStone = defineRecipe("kit/hewn-stone", paintHewnStone);
/** Hammered metal, as a height map. */
export const hammered = defineRecipe("kit/hammered", paintHammered);
/** Weathered stone, as colour, height and roughness maps. */
export const weatheredStone = defineRecipe("kit/weathered-stone", paintWeatheredStone);
/** Cobbled stone, as colour, height and roughness maps. */
export const cobbledStone = defineRecipe("kit/cobbled-stone", paintCobbledStone);
