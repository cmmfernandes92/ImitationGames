import { clamp01, lerp, makeNoise, smooth } from "./noise.ts";

/**
 * A vent: a cone of sinter built up round a mouth that breathes steam, ribbed down its sides where the water ran,
 * lumpy as it was laid down, stepped low on its skirt, and hollow at the top. No three.js: a land raises its cones
 * with this, and a cone standing on level ground is made of the same.
 */

/** At a point: how high the cone stands (0 outside it; the mouth already hollowed out), how far inside its mouth (0–1), and how near the cone at all (0 beyond its skirt, 1 at its top). One answer, reused. */
export interface VentRise { rise: number; mouth: number; near: number }

/** A vent's cone. */
export interface VentOptions {
  readonly seed?: number;
  /** Metres. */
  readonly height?: number;
  /** Of its foot, metres. */
  readonly radius?: number;
  /** [x, z]: how far its top is from the middle of its foot. */
  readonly lean?: readonly [number, number];
  readonly ribs?: number;
  /** How far its foot is from round, 0–1. */
  readonly ragged?: number;
  /** 0–1. */
  readonly lumpy?: number;
  /** 0: a cone, its sides hollow and its top a point; 1: a beehive, its sides steep from the foot and its top round. */
  readonly swell?: number;
  /** How wide its mouth is, as a share of its radius. */
  readonly mouth?: number;
  /** How deep, as a share of its height. */
  readonly throat?: number;
  /** The height of a step of its skirt, metres. */
  readonly tread?: number;
}

/** A vent: (dx, dz) from the middle of its foot → its rise there. */
export function makeVent({ seed = 1, height = 1, radius = 1, lean = [0, 0], ribs = 9, ragged = 0.16, lumpy = 0.26, swell = 0, mouth = 0.13, throat = 0.3, tread = 0.14 }: VentOptions = {}): (x: number, z: number) => VentRise {
  const N = makeNoise(seed + 4100), out: VentRise = { rise: 0, mouth: 0, near: 0 };
  const step = height / Math.max(6, Math.round(height / tread));
  return (x, z) => {
    out.rise = out.mouth = out.near = 0;
    const d0 = Math.hypot(x, z);
    if (d0 > radius * 1.5) return out;
    // its top is not over the middle of its foot; and no two sides of it are alike
    const up0 = Math.max(0, 1 - d0 / radius), dx = x - lean[0] * up0, dz = z - lean[1] * up0;
    const d = Math.hypot(dx, dz) * (1 + ragged * N.fbm(x * 0.9 + 31, z * 0.9, 2));
    out.near = clamp01(1 - d / (radius * 1.3));
    if (d >= radius) return out;
    const up = 1 - d / radius;
    const rill = 1 + 0.12 * Math.sin(Math.atan2(dz, dx) * ribs + 4 * N.noise(x * 0.8, z * 0.8)) * smooth(1, 0.45, up);   // ribbed, as running water leaves it
    const form = swell > 0 ? lerp(Math.pow(up, 1.5), 1 - Math.pow(1 - up, 2.4), swell) : Math.pow(up, 1.5);
    let cone = height * form * rill * (1 + lumpy * N.fbm(x * 1.9, z * 1.9 + 17, 3));                                    // and lumpy, as it was laid down
    if (cone < height * 0.5) cone = lerp(cone, Math.round(cone / step) * step, 0.55);                                   // and stepped, low down
    out.mouth = Math.exp(-((d / (radius * mouth)) ** 2));
    out.rise = Math.max(0, cone - height * throat * out.mouth);
    return out;
  };
}
