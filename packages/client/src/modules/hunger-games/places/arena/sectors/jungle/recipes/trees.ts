import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { kapokShape, rootShape, type KapokClearanceKind } from "../../../../../../../stage/kit/nature/recipes/kapok.ts";
import type { JungleTiles } from "../../../../../../../stage/kit/recipes/jungle-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { JungleMaterialKey, JungleRimEdge, JungleTreeState, MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";
import { HEAD, type JunglePlacement } from "./placement.ts";

/**
 * Great kapok tree planning, rim-tree placement, bark painting, canopy clearance, and surface roots.
 */

type Noise = ReturnType<typeof makeNoise>;

/** Clearance and bark-painting callbacks shared between kapoks and understorey young trees. */
export interface JungleBarkTools {
  openAt(x: number, y: number, z: number, what?: KapokClearanceKind): number;
  barkPaint(foot: number, tone?: number, tree?: JungleTreeState | null): (out: PaintOut, pt: Readonly<PaintPoint>) => void;
}

/** Plans named kapok trees and rim-edge trees in deterministic RNG order before terrain heave. */
export function planJungleTrees(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  seed: number,
  r: () => number,
): { trees: JungleTreeState[]; alongRim: JungleRimEdge[] } {
  const { away, hexAt, point } = F;
  const { RIM, FOREIGN } = F.edges;
  const inSector = (x: number, z: number): boolean => !!hexAt(x, z);

  const trees: JungleTreeState[] = O.trees.map((t, i) => {
    const [x, z] = point(t.at);
    return {
      x, z, height: t.height, girth: t.girth, reach: t.reach, crown: t.crown,
      ...(t.limbs !== undefined ? { limbs: t.limbs } : {}),
      ...(t.boughs !== undefined ? { boughs: t.boughs } : {}),
      seed: seed * 31 + i * 7,
      foot: 0,
      rise: 0,
      trunkAt: () => [x, 0, z],
    };
  });
  const alongRim: JungleRimEdge[] = RIM.map((seg) => {
    const len = Math.hypot(seg[2] - seg[0], seg[3] - seg[1]);
    const tx = (seg[2] - seg[0]) / len;
    const tz = (seg[3] - seg[1]) / len;
    const side = inSector(seg[0] + tx * len * 0.5 - tz * 0.5, seg[1] + tz * len * 0.5 + tx * 0.5) ? 1 : -1;
    const nx = -tz * side;
    const nz = tx * side;
    return {
      len, tx, tz, nx, nz,
      at: (s: number, inset: number): [number, number] => [seg[0] + tx * s + nx * inset, seg[1] + tz * s + nz * inset],
      hex: hexAt(seg[0] + tx * len * 0.5 + nx * 0.5, seg[1] + tz * len * 0.5 + nz * 0.5),
    };
  });
  {
    const Q = O.rimTrees;
    const spots: { x: number; z: number; room: number }[] = [];
    for (const edgeSeg of alongRim) {
      for (let s = 0.4; s < edgeSeg.len - 0.3; s += 0.45) {
        for (const inset of Q.inset) {
          const [x, z] = edgeSeg.at(s, inset);
          if (inSector(x, z)) spots.push({ x, z, room: Math.min(things.room(x, z), F.podRoom(x, z) - 0.3, away(FOREIGN, x, z) - 3.6) + 0.3 * r() });
        }
      }
    }
    spots.sort((a, b) => b.room - a.room);
    for (const s of spots) {
      if (s.room < Q.room) break;
      if (!land.dry(s.x, s.z, 0.8) || trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < (t.rim ? Q.apart : t.girth + 2.1))) continue;
      const big = r();
      trees.push({
        x: s.x, z: s.z, rim: true,
        height: lerp(Q.height[0], Q.height[1], big),
        girth: lerp(Q.girth[0], Q.girth[1], big),
        reach: range(r, 0.45, 0.7),
        crown: range(r, Q.crown[0], Q.crown[1]),
        limbs: Q.limbs,
        boughs: Q.boughs,
        seed: seed * 37 + trees.length * 11,
        foot: 0,
        rise: 0,
        trunkAt: () => [s.x, 0, s.z],
      });
    }
  }
  return { trees, alongRim };
}

/** Creates canopy-clearance and mossy-bark painting helpers for great trees and young trees. */
export function makeBarkTools(
  O: MawConfig,
  N: Noise,
  F: SectorFrame,
  things: SectorPlotCollector<JungleMaterialKey>,
  place: JunglePlacement,
): JungleBarkTools {
  const C = O.colors;
  const { away } = F;
  const { FOREIGN } = F.edges;

  const openAt = (x: number, _y: number, z: number, what: KapokClearanceKind = "bunch"): number => {
    const bunch = what === "bunch";
    if (!place.inSector(x, z)) return !place.onBoard(x, z) && away(FOREIGN, x, z) > (bunch ? 2.3 : 1.0) ? 1 : 0;
    if (away(FOREIGN, x, z) < (bunch ? 2.1 : 0.9)) return 0;
    const room = things.room(x, z);
    if (what === "leaf") return room < -0.25 ? 0 : 1;
    if (what === "strand") return room < 0.2 ? 0 : 1;
    return room < 0.75 ? 0 : room < 1.3 ? 0.55 : 1;
  };
  const barkPaint = (foot: number, tone = 1, tree: JungleTreeState | null = null) =>
    (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
      const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
      const blot = N.fbm(x * 0.9 + y * 0.7 + 30, z * 0.9 - y * 0.5, 3);
      const up0 = y - foot;
      const hollow = tree ? smooth(tree.girth * 2.3, tree.girth * 1.25, Math.hypot(x - tree.x, z - tree.z)) * smooth(tree.rise * 1.05, tree.rise * 0.35, up0) : 0;
      for (let i = 0; i < 3; i++) out.base[i] = lerp(C.bark[i] as number, C.dark[i] as number, Math.max(0.75 * smooth(-0.1, 0.45, blot), hollow)) * tone * (1 + 0.3 * n) * (1 - 0.72 * hollow);
      blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
      out.mix = Math.max(smooth(3.4, 0.2, up0), 0.7 * smooth(0.3, 0.8, up) * smooth(10, 4, up0), 0.72 * smooth(0.08, 0.42, N.fbm(x * 0.5 + y * 0.35 + 3, z * 0.5 + y * 0.3, 3))) * (0.6 + 0.7 * n) * (1 - 0.85 * hollow);
    };

  return { openAt, barkPaint };
}

/** Builds all great kapok trunks/crowns, prunes rim trespassers, and traces surface roots. */
export function buildGreatTreesAndRoots(
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  tiles: JungleTiles,
  place: JunglePlacement,
  barkTools: JungleBarkTools,
  trees: JungleTreeState[],
  r: () => number,
): void {
  const { away } = F;
  const { RIM, FOREIGN } = F.edges;
  const height = land.height;

  for (const t of trees) {
    place.stays("a great tree", t.x, t.z, t.girth * 1.5, { over: t.crown * 0.75 });
    t.foot = height(t.x, t.z);
    t.rise = 1.7 + t.girth * 2.6;
    const made = kapokShape({
      tiles, seed: t.seed, height: t.height, girth: t.girth, fins: 3 + Math.floor(r() * 3), reach: t.reach, rise: t.rise,
      limbs: t.limbs ?? 5, boughs: t.boughs ?? [0.8, 0.99], strands: t.rim ? 9 : 14,
      crown: { radius: t.crown, bunches: 2, leaves: 7, size: t.rim ? [1.1, 1.7] : [1.15, 1.85] },
      open: (x, y, z, what) => barkTools.openAt(t.x + x, y, t.z + z, what),
      allow: (a) => {
        let d = 0.3;
        for (; d < 3.2; d += 0.1) {
          const x = t.x + Math.cos(a) * (d + 0.25);
          const z = t.z + Math.sin(a) * (d + 0.25);
          if (!place.inSector(x, z) || things.room(x, z) < 0.12 || F.podRoom(x, z) < 0.12 || away(FOREIGN, x, z) < 0.3 || away(RIM, x, z) < 0.5 || !land.dry(x, z, 0.1)) break;
        }
        return d;
      },
    });
    t.made = made;
    const at: [number, number, number] = [t.x, t.foot, t.z];
    const trunk = stand(made.trunk, { at });
    const crown = stand(made.crown, { at });
    if (t.rim && (place.trespass(trunk, 2.2).way || place.found.over || place.trespass(crown, HEAD).way || place.found.over)) {
      t.gone = true;
      trunk.dispose();
      crown.dispose();
      made.trunk.dispose();
      made.crown.dispose();
      continue;
    }
    for (const [what, g, head] of [["trunk", trunk, 2.2], ["crown", crown, HEAD]] as const) {
      const f = place.trespass(g, head);
      if (f.way) console.warn(`jungle: the ${what} of the great tree at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} is in an orb's way (${f.way} points of it)`);
      if (f.over) console.warn(`jungle: the ${what} of the great tree at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} reaches over another sector (${f.over} points of it)`);
    }
    things.add(t.x, t.z, "bark", paintGeometry(trunk, barkTools.barkPaint(t.foot, 1, t)), { layer: "major", reach: 0 });
    things.add(t.x, t.z, "leaf", crown, { layer: "major", reach: 0 });
    made.trunk.dispose();
    made.crown.dispose();
    t.trunkAt = (up) => {
      const [cx, cz] = made.centre(up);
      return [t.x + cx, t.foot + up, t.z + cz];
    };
  }
  for (let i = trees.length - 1; i >= 0; i--) if (trees[i]!.gone) trees.splice(i, 1);

  for (const t of trees) {
    for (const { a, far } of t.made!.fins) {
      let x = t.x + Math.cos(a) * t.reach * far * 0.8;
      let z = t.z + Math.sin(a) * t.reach * far * 0.8;
      let way = a + range(r, -0.3, 0.3);
      const long = range(r, 1.2, 3.4) * (0.6 + t.girth);
      const path: [number, number, number][] = [];
      const thick = t.girth * range(r, 0.2, 0.3);
      for (let s = 0; s * 0.3 < long; s++) {
        const lift = thick * (1 - (s * 0.3) / long) * 0.35 - 0.02;
        path.push([x, height(x, z) + lift, z]);
        way += range(r, -0.28, 0.28);
        let nx = x + Math.cos(way) * 0.3;
        let nz = z + Math.sin(way) * 0.3;
        let turned = 0;
        while (turned < 5 && (things.room(nx, nz) < 0.2 || F.podRoom(nx, nz) < 0.12)) {
          way += 0.42 * (turned % 2 ? -1 : 1) * (turned + 1);
          nx = x + Math.cos(way) * 0.3;
          nz = z + Math.sin(way) * 0.3;
          turned++;
        }
        if (turned >= 5 || !place.inSector(nx, nz) || away(FOREIGN, nx, nz) < 0.35 || away(RIM, nx, nz) < 0.6 || !land.dry(nx, nz, -0.05)) break;
        x = nx;
        z = nz;
      }
      if (path.length < 4) continue;
      const mid = path[Math.floor(path.length / 2)] as [number, number, number];
      things.add(mid[0], mid[2], "bark", paintGeometry(rootShape({ path, girth: [thick, 0.025], seed: place.rseed() }), barkTools.barkPaint(t.foot - 1.5, 0.8)), { layer: "minor", reach: 0 });
    }
  }
}
