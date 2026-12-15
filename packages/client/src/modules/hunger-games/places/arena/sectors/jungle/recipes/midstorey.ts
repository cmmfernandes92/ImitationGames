import type * as THREE from "three";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { aroidShape, bromeliadShape, bushShape, paddleShape, type AroidKind } from "../../../../../../../stage/kit/nature/recipes/broadleaf.ts";
import { fernShape } from "../../../../../../../stage/kit/nature/recipes/fern.ts";
import { retile } from "../../../../../../../stage/kit/nature/recipes/foliage.ts";
import { treeFernShape, umbrellaTreeShape } from "../../../../../../../stage/kit/nature/recipes/kapok.ts";
import type { JungleTiles } from "../../../../../../../stage/kit/recipes/jungle-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand } from "../../../../../board/recipes/plots.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { JungleMaterialKey, JungleRimEdge, JungleTreeState, MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";
import type { JungleLianaResult } from "./lianas.ts";
import type { JunglePainters } from "./paint.ts";
import type { JunglePlacement, SettlePart } from "./placement.ts";
import type { JungleBarkTools } from "./trees.ts";

/**
 * Shared undergrowth geometry pools, named broadleaf stands, rim wall vegetation, midstorey/understorey trees, fork pitchers, and trunk climbers.
 */

/** Shared plant prototype pools and sampling helpers reused by the undergrowth scatter pass. */
export interface JungleFloraPools {
  readonly fernKinds: readonly THREE.BufferGeometry[];
  readonly aroidKinds: readonly THREE.BufferGeometry[];
  readonly bushKinds: readonly THREE.BufferGeometry[];
  readonly bromKinds: readonly THREE.BufferGeometry[];
  any<T>(list: readonly T[]): T;
  greens(): [number, number, number];
  less(n: number): number;
  dispose(): void;
}

/** Builds shared plant pools, named stands, rim wall, midstorey/understorey trees, fork pitchers, and epiphytes. */
export function buildMidstorey(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  tiles: JungleTiles,
  painters: JunglePainters,
  place: JunglePlacement,
  barkTools: JungleBarkTools,
  lianas: JungleLianaResult,
  jungle: readonly FrameHex[],
  trees: readonly JungleTreeState[],
  alongRim: readonly JungleRimEdge[],
  seed: number,
  r: () => number,
): JungleFloraPools {
  const C = O.colors;
  const P = O.pitcher;
  const { away, hexAt, point } = F;
  const { RIM, FOREIGN } = F.edges;
  const height = land.height;

  const fernKinds = Array.from({ length: 6 }, (_, i) => retile(fernShape({ seed: seed + i, fronds: 8 + (i % 4), length: 0.85, width: 0.32, droop: 0.8 + 0.12 * i }), tiles.frond));
  const aroidKindOrder: readonly AroidKind[] = ["ear", "ear", "caladium", "monstera"];
  const aroidKinds = Array.from({ length: 8 }, (_, i) => aroidShape({ tiles, seed: seed + 20 + i, leaves: 4 + (i % 3), stalk: [0.25, 0.55], blade: [0.3, 0.55], kind: aroidKindOrder[i % 4] as AroidKind, hold: 0.2 + 0.15 * (i % 4), spread: 0.75 }));
  const bushKinds = Array.from({ length: 5 }, (_, i) => bushShape({ tiles, seed: seed + 40 + i, sprays: 6 + (i % 3), length: [0.45, 0.95] }));
  const bromKinds = Array.from({ length: 5 }, (_, i) => bromeliadShape({ tiles, seed: seed + 50 + i, size: 0.55, leaves: 16, open: 0.6 + 0.08 * i, spike: i === 2 ? 0.3 : 0 }));
  const any = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)] as T;
  const greens = (): [number, number, number] => {
    const g = range(r, 0.72, 1.12);
    return [g * range(r, 0.9, 1.15), g, g * range(r, 0.8, 1)];
  };

  const fernWood = painters.mossy(C.dark, (_y, up) => 0.35 * smooth(0.3, 0.8, up), 1.4);
  const less = (n: number): number => 1 - 0.08 * n;
  const standTreeFern = (x: number, z: number, f: { readonly height: number; readonly length: number }, o?: { tries?: number; quiet?: boolean }) =>
    place.settle("a tree fern", x, z, (n) => {
      const made = treeFernShape({ tiles, seed: place.rseed(), height: f.height * (1 + 0.04 * n), girth: 0.11 + f.height * 0.012, fronds: 13, length: f.length * less(n) });
      const at: [number, number, number] = [x, height(x, z), z];
      const turn = r() * 6.28;
      const out: SettlePart[] = [["bark", paintGeometry(stand(made.trunk, { at, turn }), fernWood)], ["leaf", stand(made.crown, { at, turn })]];
      made.trunk.dispose();
      made.crown.dispose();
      return out;
    }, o);
  const standPaddle = (x: number, z: number, p: { readonly stem: number; readonly blade: readonly [number, number] }, o?: { tries?: number; quiet?: boolean }) =>
    place.settle("a banana", x, z, (n) => {
      const made = paddleShape({ tiles, seed: place.rseed(), stem: p.stem * (1 + 0.06 * n), girth: 0.07 + p.stem * 0.025, leaves: 7 - Math.floor(n / 3), blade: [p.blade[0] * less(n), p.blade[1] * less(n)] });
      const stood = stand(made, { at: [x, height(x, z), z], turn: r() * 6.28 });
      made.dispose();
      return [["leaf", stood]];
    }, o);
  const standEar = (x: number, z: number, e: { readonly leaves: number; readonly stalk: readonly [number, number]; readonly blade: readonly [number, number]; readonly kind: AroidKind; readonly hold: number; readonly fan?: number }, o?: { tries?: number; quiet?: boolean }) =>
    place.settle("an elephant's ear", x, z, (n) => {
      const made = aroidShape({
        tiles, seed: place.rseed(), leaves: e.leaves, stalk: [e.stalk[0], e.stalk[1] * (1 + 0.03 * n)],
        blade: [e.blade[0] * less(n), e.blade[1] * less(n)], kind: e.kind, hold: Math.min(1, e.hold + 0.09 * n),
        spread: 0.5 - 0.03 * n, fan: e.fan ?? 6.2832, face: Math.atan2(-z, -x),
      });
      const stood = stand(made, { at: [x, height(x, z), z] });
      made.dispose();
      return [["leaf", stood]];
    }, o);
  const forks: [number, number, number][] = [];
  const standYoungTree = (x: number, z: number, tall: number, o?: { tries?: number; quiet?: boolean }): boolean => {
    let its: [number, number, number][] = [];
    const ok = place.settle("a young tree", x, z, () => {
      const tree = umbrellaTreeShape({
        tiles, seed: place.rseed(), height: tall, girth: 0.07 + tall * 0.008, forks: 2 + Math.floor(r() * 2),
        leaves: 7, size: [1.0, 1.4], open: (px, py, pz) => barkTools.openAt(x + px, py, z + pz, "leaf"),
      });
      const at: [number, number, number] = [x, height(x, z), z];
      const out: SettlePart[] = [["bark", paintGeometry(stand(tree.trunk, { at }), barkTools.barkPaint(at[1], 1.15))], ["leaf", stand(tree.crown, { at })]];
      its = tree.forks.map((f): [number, number, number] => [x + f[0], at[1] + f[1], z + f[2]]);
      tree.trunk.dispose();
      tree.crown.dispose();
      return out;
    }, o);
    if (ok) forks.push(...its);
    return ok;
  };

  for (const f of O.treeFerns) { const [x, z] = point(f.at); place.stays("a tree fern", x, z, 0.35); standTreeFern(x, z, f); }
  for (const p of O.paddles) { const [x, z] = point(p.at); place.stays("a banana", x, z, 0.3); standPaddle(x, z, p); }
  for (const e of O.ears) { const [x, z] = point(e.at); place.stays("an elephant's ear", x, z, 0.3); standEar(x, z, e); }
  for (const b of O.bromeliads) {
    const [x, z] = point(b.at);
    place.stays("a bromeliad", x, z, 0.3);
    place.settle("a bromeliad", x, z, (n) => {
      const made = bromeliadShape({ tiles, seed: place.rseed(), size: b.size * less(n), leaves: 22, open: 0.75 - 0.05 * n, spike: r() < 0.5 ? b.size * 0.5 : 0 });
      const stood = stand(made, { at: [x, height(x, z) + 0.02, z], turn: r() * 6.28 });
      made.dispose();
      return [["leaf", stood]];
    }, { layer: b.size > 0.95 ? "major" : "minor" });
  }
  const planted: [number, number, number][] = [
    ...trees.map((t): [number, number, number] => [t.x, t.z, t.girth + 0.9]),
    ...O.treeFerns.map((f): [number, number, number] => { const [x, z] = point(f.at); return [x, z, 1.0]; }),
    ...O.paddles.map((f): [number, number, number] => { const [x, z] = point(f.at); return [x, z, 1.0]; }),
    ...O.ears.map((f): [number, number, number] => { const [x, z] = point(f.at); return [x, z, 1.0]; }),
    ...O.flowers.map((f): [number, number, number] => { const [x, z] = point(f.at); return [x, z, f.radius + 0.3]; }),
    ...O.boulders.map((b): [number, number, number] => [b.at[0], b.at[1], b.size * 0.6]),
  ];
  const apart = (x: number, z: number, gap: number): boolean => planted.every((p) => Math.hypot(p[0] - x, p[1] - z) > p[2] + gap);
  for (const edgeSeg of alongRim) {
    const Wl = O.wall;
    for (let i = 0, n = Math.round(edgeSeg.len / Wl.every); i < n; i++) {
      const [x, z] = edgeSeg.at(((i + 0.5 + range(r, -0.3, 0.3)) / n) * edgeSeg.len, range(r, Wl.inset[0], Wl.inset[1]));
      const pick = r();
      const o = { quiet: true, tries: 5 };
      if (!place.inSector(x, z) || F.podRoom(x, z) < 0.7 || things.room(x, z) < 0.3 || !land.dry(x, z, 0.5) || !apart(x, z, 0.35)) continue;
      const ok = pick < 0.3
        ? standYoungTree(x, z, range(r, 5.4, 9), o)
        : pick < 0.6
          ? standPaddle(x, z, { stem: range(r, 1.6, 2.9), blade: [1.9, 2.9] }, o)
          : pick < 0.8
            ? standTreeFern(x, z, { height: range(r, 2.6, 4.6), length: range(r, 1.8, 2.4) }, o)
            : standEar(x, z, { leaves: 5, stalk: [1.9, 3.3], blade: [1.2, 1.9], kind: r() < 0.5 ? "ear" : "caladium", hold: range(r, 0.5, 0.9) }, o);
      if (ok) planted.push([x, z, 0.55]);
    }
    for (let i = 0, n = Math.round(edgeSeg.len / Wl.brush); i < n; i++) {
      const [x, z] = edgeSeg.at(((i + r()) / n) * edgeSeg.len, range(r, 0.45, 1.25));
      const scale = range(r, 1.2, 2.2);
      if (!place.inSector(x, z) || F.podRoom(x, z) < 0.5 || away(FOREIGN, x, z) < scale + 0.3 || !land.dry(x, z, 0.5)) continue;
      if (r() < 0.6) place.grow(any(bushKinds), x, z, { scale, tint: greens(), layer: "major", reach: 0.95 * scale });
      else place.grow(any(fernKinds), x, z, { scale: scale * 1.2, tint: greens(), layer: "major", reach: 0.95 * scale });
    }
  }
  for (const h of jungle) {
    const deepIn = (x: number, z: number, from: number): boolean =>
      hexAt(x, z) === h && land.depth(x, z) > from && away(FOREIGN, x, z) > 3.6 && away(RIM, x, z) > 2.1 && F.podRoom(x, z) > 0.6 && land.dry(x, z, 0.5);
    for (let made = 0, tries = 0; made < O.midstorey && tries < 700; tries++) {
      const [x, z] = place.somewhere(h);
      const pick = r();
      const o = { quiet: true, tries: 4 };
      if (!deepIn(x, z, 4.6) || things.room(x, z) < 0.4 || !apart(x, z, 0.7)) continue;
      const ok = pick < 0.4
        ? standPaddle(x, z, { stem: range(r, 1.9, 3.1), blade: [1.9, 2.8] }, o)
        : pick < 0.7
          ? standTreeFern(x, z, { height: range(r, 2.9, 4.9), length: range(r, 1.8, 2.4) }, o)
          : standEar(x, z, { leaves: 5, stalk: [2.1, 3.5], blade: [1.2, 1.9], kind: r() < 0.5 ? "ear" : "caladium", hold: range(r, 0.5, 0.9) }, o);
      if (!ok) continue;
      planted.push([x, z, 0.9]);
      made++;
    }
    for (let made = 0, tries = 0; made < O.understorey && tries < 700; tries++) {
      const [x, z] = place.somewhere(h);
      if (!deepIn(x, z, 3.4) || things.room(x, z) < 0.5 || !apart(x, z, 0.6) || !standYoungTree(x, z, range(r, 4.6, 8.6), { quiet: true, tries: 2 })) continue;
      planted.push([x, z, 0.9]);
      made++;
    }
  }
  for (let n = 0, tries = 0; n < P.young && tries < 80 && forks.length; tries++) {
    const at = forks[Math.floor(r() * forks.length)] as [number, number, number];
    if (land.depth(at[0], at[2]) > 2.5 && lianas.freeToHang(at[0], at[2]) && lianas.hangPitcher([at[0], at[1] - 0.1, at[2]], height(at[0], at[2]), { size: lianas.sizeOf(r() < 0.55 ? 0 : 1), drop: range(r, 0.5, 2.6) })) n++;
  }

  const climber = Array.from({ length: 4 }, (_, i) => aroidShape({ tiles, seed: seed + 60 + i, leaves: 4, stalk: [0.25, 0.5], blade: [0.5, 0.85], kind: "monstera", hold: 0.15, spread: 0.9 }));
  const perch = Array.from({ length: 4 }, (_, i) => bromeliadShape({ tiles, seed: seed + 70 + i, size: 0.5, leaves: 16, open: 0.85, spike: i % 2 ? 0.3 : 0 }));
  for (const t of trees) {
    const Q = O.landmark;
    const cling = (kinds: readonly THREE.BufferGeometry[], up: number, lean: number, sizes: readonly [number, number]): void => {
      const a = r() * 6.28;
      const [cx, , cz] = t.trunkAt(up);
      const rad = t.girth * (1 - 0.3 * (up / t.height)) + 0.02;
      const x = cx + Math.cos(a) * rad;
      const z = cz + Math.sin(a) * rad;
      place.settle("a climber", x, z, () => [["leaf", stand(kinds[Math.floor(r() * 4)] as THREE.BufferGeometry, { at: [x, t.foot + up, z], turn: -a + Math.PI / 2, lean: [lean, 0], scale: range(r, sizes[0], sizes[1]) })]], { quiet: true, tries: 1 });
    };
    for (let c = 0; c < (t.rim ? 2 : Q.climbers + (t.girth > 0.45 ? 3 : 0)); c++) cling(climber, range(r, 1.4, t.height * 0.58), 0.9, [0.9, 1.8]);
    for (let c = 0; c < Q.epiphytes; c++) cling(perch, range(r, 2.2, t.height * 0.62), 0.75, [0.8, 1.4]);
  }

  return {
    fernKinds,
    aroidKinds,
    bushKinds,
    bromKinds,
    any,
    greens,
    less,
    dispose() {
      for (const g of [...fernKinds, ...aroidKinds, ...bushKinds, ...bromKinds, ...climber, ...perch]) g.dispose();
    },
  };
}
