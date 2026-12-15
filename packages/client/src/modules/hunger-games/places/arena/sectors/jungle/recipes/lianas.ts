import * as THREE from "three";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { bushShape } from "../../../../../../../stage/kit/nature/recipes/broadleaf.ts";
import { lianaShape } from "../../../../../../../stage/kit/nature/recipes/kapok.ts";
import { pitcherShape } from "../../../../../../../stage/kit/nature/recipes/pitcher.ts";
import { rafflesiaShape } from "../../../../../../../stage/kit/nature/recipes/rafflesia.ts";
import type { JungleTiles } from "../../../../../../../stage/kit/recipes/jungle-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import type { JungleMaterialKey, JungleTreeState, MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";
import type { JunglePainters } from "./paint.ts";
import type { JunglePlacement } from "./placement.ts";

/**
 * Overhead lianas, hanging glowing pitcher lanterns, drop ropes, and corpse flowers (rafflesias).
 */

/** Hanging-pitcher callbacks, glowing flower throat coordinates, and baked throat meshes returned for later passes. */
export interface JungleLianaResult {
  sizeOf(kind: number): number;
  hangPitcher(at: readonly [number, number, number], floorY: number, opts?: { readonly size?: number; readonly drop?: number; readonly face?: number | null }): boolean;
  freeToHang(x: number, z: number, opts?: { readonly gap?: number; readonly by?: JungleTreeState | null; readonly apart?: number }): boolean;
  readonly throats: [number, number, number][];
  readonly throatMeshes: BakedMeshData<JungleMaterialKey>[];
}

/** Builds lianas, hanging pitchers, trunk pitcher bunches, drop ropes, and rafflesia flowers. */
export function buildLianasAndFlowers(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  tiles: JungleTiles,
  painters: JunglePainters,
  place: JunglePlacement,
  trees: readonly JungleTreeState[],
  seed: number,
  r: () => number,
): JungleLianaResult {
  const C = O.colors;
  const P = O.pitcher;
  const { away, hexAt, point } = F;
  const { FOREIGN, OPEN } = F.edges;
  const height = land.height;

  const hung: [number, number][] = [];
  const sizeOf = (kind: number): number => {
    const s = P.sizes[kind] as [number, number];
    return range(r, s[0], s[1]);
  };
  const hangPitcher: JungleLianaResult["hangPitcher"] = (at, floorY, { size = sizeOf(1), drop = range(r, 0.3, 1.6), face = null } = {}) => {
    const room = at[1] - floorY - P.clear - size;
    if (room < 0.15) return false;
    const toHorn = Math.atan2(-at[2], -at[0]);
    const light = range(r, P.glow[0], P.glow[1]);
    const ok = place.settle("a pitcher", at[0], at[2], (n) => {
      const made = pitcherShape({
        tiles, seed: place.rseed(), size, fat: range(r, P.fat[0], P.fat[1]), drop: Math.min(drop, room),
        face: face != null ? face + range(r, -0.25, 0.25) * (n + 1) : toHorn + range(r, -0.9, 0.9) + n * 0.8,
        tint: [range(r, 0.88, 1.1), range(r, 0.82, 1.05), range(r, 0.8, 1)],
      });
      const stood = stand(made.geometry, { at });
      stood.setAttribute("aGlow", new THREE.BufferAttribute(new Float32Array(stood.attributes.position!.count).fill(light), 1));
      made.geometry.dispose();
      return [["lantern", stood]];
    }, { tries: 5, quiet: true, head: 99 });
    if (ok) hung.push([at[0], at[2]]);
    return ok;
  };
  const freeToHang: JungleLianaResult["freeToHang"] = (x, z, { gap = 0.6, by = null, apart = 1.3 } = {}) =>
    place.inSector(x, z) && things.room(x, z) >= gap && F.podRoom(x, z) > 0.2 && away(FOREIGN, x, z) > 1.2 && hung.every((h) => Math.hypot(h[0] - x, h[1] - z) > apart) && trees.every((t) => t === by || Math.hypot(t.x - x, t.z - z) > t.girth + 0.9);
  const vine = (from: readonly [number, number, number], to: readonly [number, number, number]): void => {
    things.add(to[0], to[2], "bark", paintGeometry(lianaShape({ from, to, sag: -0.22, girth: 0.03, seed: place.rseed(), steps: 6 }).wood, painters.mossy(C.dark, () => 0.3, 1.3)), { layer: "major", reach: 0, shadow: false });
  };

  O.lianas.forEach(([a, b, ha, hb, sag, pitchers], i) => {
    const A = trees[a] as JungleTreeState;
    const B = trees[b] as JungleTreeState;
    const made = lianaShape({ from: A.trunkAt(ha), to: B.trunkAt(hb), sag, girth: range(r, 0.035, 0.06), seed: seed + i * 13 });
    if (place.trespass(made.wood, 2.2).way) console.warn(`jungle: the liana between the great trees ${a} and ${b} hangs into an orb's way`);
    {
      let low = Infinity;
      let out = false;
      for (const p of made.path) {
        low = Math.min(low, p[1] - land.standing(p[0], p[2]));
        if (hexAt(p[0], p[2])?.role !== "landmark") out = true;
      }
      if (out) console.warn(`jungle: the liana between the great trees ${a} and ${b} leaves the landmark's three hexes`);
      if (low < 2.6) console.warn(`jungle: the liana between the great trees ${a} and ${b} hangs to ${low.toFixed(2)} m over the ground`);
    }
    things.add(A.x, A.z, "bark", paintGeometry(made.wood, painters.mossy(C.dark, (_y, up) => 0.5 * smooth(0.2, 0.8, up), 1.3)), { layer: "major", reach: 0, shadow: false });
    const places = Array.from({ length: 36 }, (_, j) => made.at(0.13 + (0.74 * (j + r())) / 36)).sort((p, q) => things.room(q[0], q[2]) - things.room(p[0], p[2]));
    let n = 0;
    for (const at of places) {
      if (n >= pitchers) break;
      if (freeToHang(at[0], at[2]) && hangPitcher(at, height(at[0], at[2]), { size: sizeOf(r() < 0.3 ? 2 : r() < 0.5 ? 0 : 1), drop: range(r, 0.3, 2.4) })) n++;
    }
    for (let s = 0; s < 3; s++) {
      const at = made.at(range(r, 0.1, 0.9));
      const tone = range(r, 0.75, 1.05);
      if (things.room(at[0], at[2]) < 0.1) continue;
      place.settle("a strand", at[0], at[2], () => {
        const strand = bushShape({ tiles, seed: place.rseed(), sprays: 2, length: [0.9, 2.2], tile: "vine", lift: [-1.55, -1.45], droop: 0, wide: 0.22 });
        const stood = place.tintOf(stand(strand, { at }), [tone, tone, tone * 0.9]);
        strand.dispose();
        return [["leaf", stood, { shadow: false }]];
      }, { tries: 1, quiet: true });
    }
  });

  {
    const carriers = trees
      .filter((t) => !t.rim)
      .map((t, i) => ({ t, order: i < 3 ? -1 : r() - (t.girth > 0.44 ? 0.5 : 0) }))
      .sort((p, q) => p.order - q.order)
      .slice(0, P.bunches)
      .map((c) => c.t);
    const kindChoices = [[2, 1, 0], [1, 2, 0], [0, 2, 1], [2, 0, 1], [1, 0, 2]] as const;
    for (const t of carriers) {
      const toHorn = Math.atan2(-t.z, -t.x);
      const ways = Array.from({ length: 12 }, (_, i) => i * 0.5236 + r() * 0.5)
        .map((a) => ({ a, worth: Math.min(1.2, things.room(t.x + Math.cos(a) * (t.girth + 0.7), t.z + Math.sin(a) * (t.girth + 0.7))) + 0.8 * Math.cos(a - toHorn) }))
        .sort((p, q) => q.worth - p.worth);
      const kinds = kindChoices[Math.floor(r() * 5)] as readonly [number, number, number];
      const many = r() < 0.6 ? 3 : 2;
      let n = 0;
      let up = range(r, 2.5, 3.6);
      for (const { a: a0 } of ways) {
        if (n) break;
        for (let kk = 0; kk < many; kk++) {
          const size = sizeOf(kinds[kk] as number);
          const a = a0 + (kk - (many - 1) / 2) * range(r, 0.5, 0.75);
          const out = t.girth + range(r, 0.5, 0.95);
          const reach = up + size * 0.75 + range(r, 0.15, 0.7);
          const [cx, , cz] = t.trunkAt(reach);
          const hold: [number, number, number] = [cx + Math.cos(a) * out, t.foot + reach, cz + Math.sin(a) * out];
          if (!freeToHang(hold[0], hold[2], { by: t, apart: 0.55 }) || !hangPitcher(hold, height(hold[0], hold[2]), { size, drop: range(r, 0.12, 0.5), face: a })) continue;
          vine([cx + Math.cos(a) * t.girth * 0.55, t.foot + reach - 0.5, cz + Math.sin(a) * t.girth * 0.55], hold);
          up += range(r, 0.7, 1.5);
          n++;
        }
      }
    }
  }

  for (let n = 0, tries = 0; n < O.ropes && tries < 200; tries++) {
    const t = trees[Math.floor(r() * trees.length)] as JungleTreeState;
    const holds = t.made!.holds;
    const hold = holds[Math.floor(r() * holds.length)] as [number, number, number];
    const from: [number, number, number] = [t.x + hold[0], t.foot + hold[1], t.z + hold[2]];
    const to: [number, number, number] = [from[0] + range(r, -0.7, 0.7), 0, from[2] + range(r, -0.7, 0.7)];
    const mid: [number, number, number] = [(from[0] + to[0]) / 2, 0, (from[2] + to[2]) / 2];
    if (![from, to, mid].every((p) => hexAt(p[0], p[2])?.role === "landmark" && away(OPEN, p[0], p[2]) > 0.7 && things.room(p[0], p[2]) > 0.3 && away(FOREIGN, p[0], p[2]) > 0.8 && F.podRoom(p[0], p[2]) > 0.2)) continue;
    to[1] = land.standing(to[0], to[2]) - 0.15;
    if (place.settle("a rope", to[0], to[2], () => [["bark", paintGeometry(lianaShape({ from, to, sag: range(r, -0.2, 0.5), girth: range(r, 0.025, 0.045), seed: place.rseed(), steps: 12 }).wood, painters.mossy(C.dark, () => 0.3, 1.3)), { shadow: false }]], { tries: 1, quiet: true, head: 99 })) n++;
  }

  const throats: [number, number, number][] = [];
  const throatMeshes: BakedMeshData<JungleMaterialKey>[] = [];
  for (const fl of O.flowers) {
    const [x, z] = point(fl.at);
    const R = fl.radius;
    const toHorn = Math.atan2(-x, -z);
    const y = height(x, z) + R * Math.sin(fl.tilt) * 0.82 + 0.05;
    place.stays("a great flower", x, z, R * 0.98);
    const made = rafflesiaShape({ tiles, seed: place.rseed(), radius: R });
    const spot = { at: [x, y, z] as [number, number, number], turn: toHorn, lean: [fl.tilt, 0] as [number, number] };
    const flower = stand(made.geometry, spot);
    if (place.trespass(flower, 99).way) console.warn(`jungle: the great flower at ${x.toFixed(1)}, ${z.toFixed(1)} lies in a slot's clear disc (${place.found.way} points of it)`);
    things.add(x, z, "leaf", flower, { layer: "major", reach: 0 });
    const disc = stand(made.glow, spot);
    throatMeshes.push({
      hex: hexAt(x, z)!.key,
      layer: "fx",
      group: null,
      slot: null,
      material: "glowMat",
      name: "jungle-throat",
      castShadow: false,
      receiveShadow: false,
      renderOrder: 2,
      ...packGeometry(disc),
    });
    throats.push([x, y + R * 0.2, z]);
    made.geometry.dispose();
    made.glow.dispose();
    const hump = stand(place.quarried(3), {
      at: [x - Math.sin(toHorn) * R * 0.22, height(x, z) - 0.12, z - Math.cos(toHorn) * R * 0.22],
      turn: r() * 6.28,
      scale: [R * 1.5, R * 1.3 * Math.tan(fl.tilt) + 0.2, R * 1.5],
    });
    if (place.trespass(hump, 99).way) console.warn(`jungle: the nest of the great flower at ${x.toFixed(1)}, ${z.toFixed(1)} lies in a slot's clear disc (${place.found.way} points of it)`);
    things.add(x, z, "stone", paintGeometry(hump, painters.mossy(C.dark, () => 1.0)), { layer: "major", reach: 0 });
  }

  return { sizeOf, hangPitcher, freeToHang, throats, throatMeshes };
}
