import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { ALDER, BIRCH, deciduousShape, WILLOW } from "../../../../../../../stage/kit/nature/recipes/deciduous.ts";
import { logShape } from "../../../../../../../stage/kit/nature/recipes/log.ts";
import type { PondTiles } from "../../../../../../../stage/kit/recipes/pond-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { MereConfig, PondMaterialKey, TreeKind } from "./config.ts";
import type { PondLand } from "./land-spec.ts";
import type { PondPainters } from "./paint.ts";
import type { PondPlacement } from "./placement.ts";

/**
 * Places hero and rim deciduous trees (willows, alders, birches) along with fallen mossy logs and root clods.
 */

const KINDS = { alder: ALDER, birch: BIRCH, willow: WILLOW };

/** Resolved tree instance kept for spacing checks by rim scrub and sheltered fern scatter. */
export interface TreeState {
  readonly kind: TreeKind;
  readonly x: number;
  readonly z: number;
  readonly rim?: boolean;
  readonly height?: number;
  readonly girth?: number;
  readonly crown?: number;
  readonly strands?: number;
  readonly lean?: readonly [number, number];
  readonly seed: number;
  foot: number;
}

/** Inputs for placing deciduous woodland trees, rim trees, and dead logs. */
export interface PondTreesInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly N: ReturnType<typeof makeNoise>;
  readonly seed: number;
  readonly land: PondLand;
  readonly things: SectorPlotCollector<PondMaterialKey>;
  readonly tiles: PondTiles;
  readonly painters: PondPainters;
  readonly place: PondPlacement;
}

/** Places all deciduous trees, rim woodland trees, and dead fallen logs, returning placed tree records. */
export function placeTreesAndLogs({ O, F, N, seed, land, things, tiles, painters, place }: PondTreesInputs): TreeState[] {
  const C = O.colors;
  const { point } = F;
  const height = land.height;
  const W = land.level;
  const { barkPaint, deadPaint } = painters;
  const { r, rseed, HEAD, stays, mirrored, openAt, trespass, rimSpots } = place;

  const LEAFTINT: Record<TreeKind, () => [number, number, number]> = {
    alder: () => { const g = range(r, 0.72, 0.95); return [g * 0.92, g, g * 0.8]; },
    birch: () => { const g = range(r, 0.92, 1.15); return [g * 1.04, g, g * 0.72]; },
    willow: () => { const g = range(r, 0.88, 1.12); return [g * 1.02, g * 1.04, g * 0.78]; },
  };

  const trees: TreeState[] = O.trees.map((t, i) => {
    const [x, z] = point(t.at);
    return {
      kind: t.kind, x, z,
      ...(t.height !== undefined ? { height: t.height } : {}),
      ...(t.girth !== undefined ? { girth: t.girth } : {}),
      ...(t.crown !== undefined ? { crown: t.crown } : {}),
      ...(t.strands !== undefined ? { strands: t.strands } : {}),
      ...(t.lean !== undefined ? { lean: t.lean } : {}),
      seed: seed * 29 + i * 11,
      foot: 0,
    };
  });

  {
    const Q = O.rimTrees;
    for (const s of rimSpots(Q.inset)) {
      if (s.room < Q.room) break;
      if (!land.dry(s.x, s.z, 0.5) || trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < Q.apart)) continue;
      const kind = Q.kinds[trees.length % Q.kinds.length] as TreeKind;
      const big = r();
      trees.push({ kind, x: s.x, z: s.z, rim: true, height: lerp(Q.height[0], Q.height[1], big), crown: KINDS[kind].crown.radius * lerp(Q.crown[0], Q.crown[1], big), seed: seed * 37 + trees.length * 13, foot: 0 });
    }
  }

  for (const t of trees) {
    const Q = KINDS[t.kind];
    const crown = t.crown ?? Q.crown.radius;
    const girth = t.girth ?? Q.girth;
    t.foot = height(t.x, t.z);
    if (!stays(`a ${t.kind}`, t.x, t.z, girth * (Q.stems > 1 ? 3 : 1.8), { over: girth * 2 })) continue;
    {
      const wet = land.sample(t.x, t.z).depth;
      if (wet > 0.12) console.warn(`pond: the ${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} stands in ${wet.toFixed(2)} m of water`);
    }
    const szScale = Math.min(1, 0.55 + (0.45 * crown) / Q.crown.radius);
    const made = deciduousShape({
      tiles, ...Q, seed: t.seed, height: t.height ?? Q.height, girth,
      strands: t.strands ?? ("strands" in Q ? Q.strands : 0),
      lean: t.lean ?? [range(r, -0.03, 0.03), range(r, -0.03, 0.03)],
      crown: { ...Q.crown, radius: crown, size: [Q.crown.size[0] * szScale, Q.crown.size[1] * szScale] },
      tint: LEAFTINT[t.kind],
      open: (x, y, z, what) => openAt(t.x + x, t.foot + y, t.z + z, what),
      drop: (x, y, z) => t.foot + y - Math.max(land.standing(t.x + x, t.z + z), W) - range(r, 0.12, 0.5),
    });
    const spot = { at: [t.x, t.foot, t.z] as [number, number, number] };
    const trunk = stand(made.trunk, spot);
    const leaves = stand(made.crown, spot);
    for (const [what, g, head] of [["trunk", trunk, 2.2], ["crown", leaves, HEAD]] as const) {
      const q = trespass(g, head);
      if (q.way) console.warn(`pond: the ${what} of the ${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} is in an orb's way (${q.way} points of it)`);
      if (q.over) console.warn(`pond: the ${what} of the ${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} reaches over another sector (${q.over} points of it)`);
    }
    mirrored(leaves, t.kind === "alder" ? C.far.crown : C.far[t.kind], { every: 2, radius: 0.42 });
    mirrored(trunk, C.far.wood, { every: 4, radius: 0.14 });
    things.add(t.x, t.z, "bark", paintGeometry(trunk, barkPaint(t.kind, t.foot)), { layer: "major", reach: 0 });
    things.add(t.x, t.z, "leaf", leaves, { layer: "major", reach: 0 });
    made.trunk.dispose();
    made.crown.dispose();
  }

  // dead logs
  const layLog = (
    from: readonly [number, number],
    to: readonly [number, number],
    { girth, roots = 0, stubs = 5, layer = "major" as PlotLayer, lie = [height(from[0], from[1]), height(to[0], to[1])] as readonly [number, number], taper = 0.55 }: {
      readonly girth: number;
      readonly roots?: number;
      readonly stubs?: number;
      readonly layer?: PlotLayer;
      readonly lie?: readonly [number, number];
      readonly taper?: number;
    },
  ): void => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const spot = { at: [from[0], lie[0], from[1]] as [number, number, number], turn: Math.atan2(-(to[1] - from[1]), to[0] - from[0]), lean: [0, Math.atan2(lie[1] - lie[0], length)] as [number, number] };
    const shape = logShape({ seed: rseed(), length, girth, taper, roots, stubs });
    const mid: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const wood = stand(shape.wood, spot);
    const q = trespass(wood, 2.2);
    if (q.way) console.warn(`pond: the fallen tree from ${from[0].toFixed(1)}, ${from[1].toFixed(1)} lies in an orb's way (${q.way} points of it)`);
    if (q.over) console.warn(`pond: the fallen tree from ${from[0].toFixed(1)}, ${from[1].toFixed(1)} reaches over another sector`);
    for (let i = 0; i <= 8; i++) {
      const x = lerp(from[0], to[0], i / 8);
      const z = lerp(from[1], to[1], i / 8);
      if (F.podRoom(x, z) < girth) console.warn(`pond: the fallen tree lies over a pod's place at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    mirrored(wood, C.far.wood, { every: 6, radius: girth * 0.8 });
    things.add(mid[0], mid[1], "bark", paintGeometry(wood, deadPaint), { layer, reach: 0 });
    if (shape.clod) {
      things.add(
        mid[0], mid[1], "ground",
        paintGeometry(stand(shape.clod, spot), (out, p) => {
          const n = N.fbm(p.x * 2.1, p.z * 2.1 + p.y, 2);
          blend(out.base, C.mud, C.earth, 0.4 + 0.3 * n);
          for (let i = 0; i < 3; i++) out.over[i] = C.moss[i] as number;
          out.mix = 0.6 * smooth(0.4, 0.9, p.up);
        }),
        { layer, reach: 0 },
      );
    }
    shape.wood.dispose();
    shape.clod?.dispose();
  };

  if (O.log) {
    const G = O.log;
    const bed = Math.max(height(G.top[0], G.top[1]), W - 0.34);
    layLog(G.butt, G.top, { girth: G.girth, roots: G.roots, stubs: 6, lie: [height(G.butt[0], G.butt[1]) - 0.05, bed], taper: 0.5 });
  }
  if (O.smallLog) layLog(O.smallLog.from, O.smallLog.to, { girth: O.smallLog.girth, stubs: 2, layer: "minor", taper: 0.7 });

  return trees;
}
