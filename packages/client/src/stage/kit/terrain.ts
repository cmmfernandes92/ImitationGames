import * as THREE from "three";
import { natureMaterials } from "./nature-materials.ts";
import { range, type Random } from "./rng.ts";

/* ------------------------------------------------------------------ *
 * Background mountains.
 *
 * Each ridge is a flat silhouette panel facing the place (distant
 * terrain has no useful parallax, and one panel = one clean fog value).
 * The outline used to be a handful of straight segments — it read as
 * triangles. It is now sampled densely from a few gaussian summits plus
 * ridged fractal noise, so ridgelines have shoulders, cols, secondary
 * peaks and a broken, eroded edge instead of a sawtooth.
 * ------------------------------------------------------------------ */

/** 1-D value noise with per-ridge random lattice. */
function noise1D(r: Random): (x: number, octaves?: number, ridged?: boolean) => number {
  const lat = Float32Array.from({ length: 256 }, () => r());
  const val = (x: number): number => {
    const i = Math.floor(x), f = x - i;
    const a = lat[i & 255] as number, b = lat[(i + 1) & 255] as number;
    const t = f * f * (3 - 2 * f);
    return a + (b - a) * t;
  };
  return (x: number, octaves = 4, ridged = false) => {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
      let n = val(x * freq + o * 17.3) * 2 - 1;
      if (ridged) n = 1 - Math.abs(n);           // sharp creases → ridge-like
      sum += n * amp; norm += amp;
      amp *= 0.5; freq *= 2.1;
    }
    return sum / norm;
  };
}

/** Eroded ridge outline across `width`, tallest near the centre. */
function ridgeShape(r: Random, { width, height, peaks = 3, base = 30 }: { width: number; height: number; peaks?: number; base?: number }): THREE.Shape {
  const n = noise1D(r);
  // summits: gaussian bumps, the main one near centre, others as shoulders
  const summits: { x: number; h: number; w: number; sharp: number }[] = [];
  for (let i = 0; i < peaks; i++) {
    const main = i === 0;
    summits.push({
      x: main ? range(r, -0.12, 0.12) : range(r, -0.46, 0.46),
      h: main ? 1 : range(r, 0.45, 0.82),
      w: main ? range(r, 0.16, 0.26) : range(r, 0.08, 0.18),
      sharp: range(r, 1.2, 2.2),                // exponent: >2 = pointed, <2 = domed
    });
  }
  const profile = (t: number): number => {                      // t ∈ [-0.5, 0.5]
    let y = 0;
    for (const s of summits) {
      const d = Math.abs(t - s.x) / s.w;
      y = Math.max(y, s.h * Math.exp(-Math.pow(d, s.sharp)));
    }
    const envelope = Math.cos(Math.PI * t) ** 0.6;   // fade to the shoulders
    const detail = n(t * 9 + 3, 4, true) * 0.16 + n(t * 28, 3) * 0.05;
    return height * Math.max(0.06, (y * 0.78 + 0.22 * envelope) + detail * envelope);
  };

  const s = new THREE.Shape();
  const N = 72;
  s.moveTo(-width / 2, -base);
  s.lineTo(-width / 2, profile(-0.5) * 0.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N - 0.5;
    s.lineTo(t * width, profile(t));
  }
  s.lineTo(width / 2, profile(0.5) * 0.5);
  s.lineTo(width / 2, -base);
  s.closePath();
  return s;
}

/** One flat ridge panel, standing on the ground, turned to face the origin. */
export function makeRidge(r: Random, { width = 180, height = 110, peaks = 3, distance = 220, angle = 0, tone = 0.5 } = {}) {
  const geo = new THREE.ShapeGeometry(ridgeShape(r, { width, height, peaks }));
  const mat = natureMaterials().mountain.clone();
  mat.color = new THREE.Color(0x4e545e).lerp(new THREE.Color(0x9aa1ab), tone);  // aerial perspective
  const m = new THREE.Mesh(geo, mat);
  m.name = 'ridge';
  m.castShadow = m.receiveShadow = false;
  m.userData.noAO = true;
  m.position.set(Math.sin(angle) * distance, -2, Math.cos(angle) * distance);
  m.lookAt(0, m.position.y, 0);
  return m;
}

/**
 * Three layered rings of ridges: a dominant near massif behind the place,
 * a mid ring closing the horizon, and a pale far ring dissolving into mist.
 */
export function makeMountainRange(r: Random): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mountains';

  const LAYERS = [
    { count: 5,  distance: [170, 200], width: [200, 260], height: [105, 150], peaks: 3, tone: [0.06, 0.2]  },
    { count: 7,  distance: [250, 290], width: [230, 310], height: [80, 120],  peaks: 4, tone: [0.3, 0.46]  },
    { count: 9,  distance: [330, 380], width: [270, 350], height: [55, 90],   peaks: 5, tone: [0.58, 0.76] },
  ] as const;

  for (const L of LAYERS) {
    for (let i = 0; i < L.count; i++) {
      const angle = Math.PI + (i / L.count) * Math.PI * 2 + range(r, -0.12, 0.12);
      g.add(makeRidge(r, {
        width: range(r, L.width[0], L.width[1]),
        height: range(r, L.height[0], L.height[1]),
        peaks: L.peaks,
        distance: range(r, L.distance[0], L.distance[1]),
        angle,
        tone: range(r, L.tone[0], L.tone[1]),
      }));
    }
  }
  return g;
}

/** Ground far beyond the place itself. */
export function makeTerrain(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(420, 64), natureMaterials().terrain);
  m.name = 'terrain';
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.5;
  m.receiveShadow = true;
  return m;
}

