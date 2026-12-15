import { makeVapour, type VapourSource } from "../../../../../../stage/kit/land/vapour.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { CauldronConfig } from "./recipes/config.ts";
import type { LagoonBreathData, LagoonHexLayers } from "./recipes/types.ts";

/**
 * Per-hex vapour particle builders and cross-sector plume drift verification for the lagoon sector.
 */

/** Vapour particle system instance returned by `makeVapour`. */
export type LagoonVapour = ReturnType<typeof makeVapour>;

/** Builds per-hex steam systems from the recipe's plain-data breath points. */
export function buildLagoonSteam(params: {
  readonly F: SectorFrame;
  readonly O: CauldronConfig;
  readonly seed: number;
  readonly envSize: number;
  readonly breaths: readonly LagoonBreathData[];
  readonly parts: ReadonlyMap<string, LagoonHexLayers>;
}): { readonly steams: LagoonVapour[]; readonly checkDrift: () => void } {
  const { F, O, seed, envSize, breaths, parts } = params;
  const { k, hexAt, world } = F;
  const Q = O.steam;
  const steams: LagoonVapour[] = [];
  const source = (b: LagoonBreathData): VapourSource & { readonly life: number; readonly size: readonly [number, number]; readonly bend: number } => {
    const s = b.strength;
    if (b.kind === "plume") {
      return {
        at: world(b.x, b.y + 0.02, b.z),
        spread: [0.07 * k, 0.03 * k, 0.07 * k],
        rise: [0, (Q.plume.rise[0] + Q.plume.rise[1] * s) * k, 0],
        loose: 0.3,
        life: Q.plume.life[0] + Q.plume.life[1] * s,
        size: [Q.plume.size[0] * (0.6 + 0.4 * s) * k, (Q.plume.size[1] + Q.plume.size[2] * s) * k],
        opacity: Q.plume.opacity * Math.min(1.15, 0.35 + 0.65 * s),
        count: Math.round(Q.plume.count * Math.min(s, 1.6)),
        bend: 1,
      };
    }
    if (b.kind === "wisp") {
      return {
        at: world(b.x, b.y + 0.05, b.z),
        spread: [s * 0.5 * k, 0.03 * k, s * 0.5 * k],
        rise: [0, 0.42 * k, 0],
        loose: 0.4, life: 4.5, size: [0.2 * k, 1.1 * k], opacity: Q.wisp.opacity, count: Math.round(Q.wisp.count * s), bend: 1,
      };
    }
    if (b.kind === "thread") {
      return {
        at: world(b.x, b.y + 0.01, b.z),
        spread: [0.05 * k, 0.01 * k, 0.05 * k],
        rise: [0, 0.34 * k, 0],
        loose: 0.4, life: 3.2, size: [0.05 * k, 0.42 * k], opacity: Q.thread.opacity * s, count: Q.thread.count, bend: 0.8,
      };
    }
    return {
      at: world(b.x, b.y + Q.haze.lift, b.z),
      spread: [s * 0.75 * k, 0.1 * k, s * 0.6 * k],
      rise: [0, 0.11 * k, 0],
      loose: 0.5, life: 9, size: [Q.haze.size[0] * k, Q.haze.size[1] * k], opacity: Q.haze.opacity, count: Q.haze.count, bend: 0.5,
    };
  };
  for (const h of F.hexes) {
    const sources = breaths.filter((b) => b.hexKey === h.key).map(source);
    if (!sources.length) continue;
    const steam = makeVapour({ seed: seed + 5 + steams.length, name: `lagoon-steam ${h.key}`, sources });
    parts.get(h.key)!.fx.add(steam.mesh);
    steams.push(steam);
  }

  const checkDrift = (): void => {
    const [wx, wz] = [O.wind[0], O.wind[2]];
    const onBoard = (x: number, z: number): boolean => {
      const fq = ((2 / 3) * x) / envSize;
      const fr = (-x / 3 + (Math.sqrt(3) / 3) * z) / envSize;
      const fs = -fq - fr;
      let q = Math.round(fq);
      let rr = Math.round(fr);
      const s = Math.round(fs);
      const dq = Math.abs(q - fq);
      const dr = Math.abs(rr - fr);
      const ds = Math.abs(s - fs);
      if (dq > dr && dq > ds) q = -rr - s;
      else if (dr > ds) rr = -q - s;
      return Math.max(Math.abs(q), Math.abs(rr), Math.abs(q + rr)) <= 3;
    };
    let strays = 0;
    for (const b of breaths) {
      const s = source(b);
      const half = s.size[1] * 0.35;
      for (let t = 0.1; t <= 1.0001; t += 0.1) {
        if (t > 0.75) break;
        const age = t * s.life;
        const x = s.at[0] + wx * s.bend * age * (0.35 + 0.65 * t);
        const z = s.at[2] + wz * s.bend * age * (0.35 + 0.65 * t);
        for (const [ox, oz] of [[half, 0], [-half, 0], [0, half], [0, -half]] as const) {
          const [lx, lz] = F.toLocal(x + ox, z + oz);
          if (!hexAt(lx, lz) && onBoard(x + ox, z + oz)) strays++;
        }
      }
    }
    if (strays) console.warn(`lagoon: steam drifts over another sector (${strays} places along its plumes)`);
  };

  return { steams, checkDrift };
}
