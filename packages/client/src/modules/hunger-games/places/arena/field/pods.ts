import * as THREE from "three";
import { patinaBronze, type CrackledMaps } from "../../../../../stage/kit/textures.ts";
import type { BoardHex } from "../../../board/geometry.ts";
import { cornerOffset, CORNERS, type CornerIndex } from "../../../board/recipes/slots.ts";
import { makePod, type Pod } from "../../../props/pod.ts";

/**
 * Loot pods placed on the arena board: placed deterministically in hex corners (flanks first, then outer, then
 * inner on non-Cornucopia hexes) and sharing one baked bronze skin across all pods.
 */

export interface PodSpot {
  readonly corner: CornerIndex;
  /** Metres inset toward the hex centre for pods beyond the first six. */
  readonly inset: number;
}

export interface PodEntry {
  readonly pod: Pod;
  readonly hex: string;
  readonly corner: CornerIndex;
  readonly home: THREE.Vector3;
  readonly turn: number;
}

export interface PodsOptions {
  readonly size?: number;
  readonly seed?: number;
  readonly hexes: readonly BoardHex[];
  readonly hexSize: number;
  readonly heightAt: (x: number, z: number) => number;
  readonly onShown?: (pod: Pod, hex: string, on: boolean) => void;
}

export type PodCounts = Readonly<Record<string, number | readonly CornerIndex[]>>;

export interface FieldPods {
  readonly group: THREE.Group;
  readonly skin: CrackledMaps;
  set(counts: PodCounts): void;
  count(hex: string): number;
  entries(hex: string): PodEntry[];
  top(hex: string): PodEntry | null;
  update(dt: number): void;
  dispose(): void;
}

const INSET = 0.75;

/** Corner spots for `count` pods on a hex with outward bearing `outward` (degrees CCW from east, or null for Cornucopia). */
export function podSpots(count: number, outward: number | null = null): PodSpot[] {
  const order: CornerIndex[] =
    outward == null
      ? [...CORNERS]
      : [...CORNERS].sort((a, b) => {
          const off = (corner: number): number => Math.abs(((((60 * corner - outward) % 360) + 540) % 360) - 180);
          const rank = (corner: number): number => Math.abs(off(corner) - 90) * 2 + off(corner) / 180;
          return rank(a) - rank(b) || a - b;
        });
  return Array.from({ length: count }, (_, i) => ({
    corner: order[i % 6] as CornerIndex,
    inset: Math.floor(i / 6) * INSET,
  }));
}

/** Creates the board's pod manager sharing one patinated bronze texture set. */
export function makePods({ size = 0.45, seed = 1, hexes, hexSize, heightAt, onShown = () => {} }: PodsOptions): FieldPods {
  const group = new THREE.Group();
  group.name = "pods";
  const skin = patinaBronze({ seed: 11 + seed, tint: [64, 45, 26], gold: [220, 162, 68] });
  const byKey = new Map(hexes.map((h) => [h.key, h]));
  const lying = new Map<string, { readonly made: PodEntry[]; count: number }>();

  function entry(hex: string, index: number, spot: PodSpot): PodEntry {
    const h = byKey.get(hex) as BoardHex;
    const [ox, oz] = cornerOffset(spot.corner, hexSize);
    const len = Math.hypot(ox, oz);
    const k = (len - spot.inset) / len;
    const x = h.centre[0] + ox * k;
    const z = h.centre[1] + oz * k;
    const pod = makePod({ size, seed: seed + index * 7 + spot.corner, light: false, skin });
    const home = new THREE.Vector3(x, heightAt(x, z), z);
    const turn = Math.atan2(h.centre[0] - x, h.centre[1] - z);
    pod.group.position.copy(home);
    pod.group.rotation.y = turn;
    group.add(pod.group);
    return { pod, hex, corner: spot.corner, home, turn };
  }

  function set(counts: PodCounts): void {
    for (const hex of new Set([...lying.keys(), ...Object.keys(counts)])) {
      const h = byKey.get(hex);
      if (!h) throw new Error(`pods: no hex "${hex}"`);
      const here = lying.get(hex) ?? { made: [], count: 0 };
      const list = here.made;
      const asked = counts[hex] ?? 0;
      const outward = h.ring === 0 ? null : (Math.atan2(-h.centre[1], h.centre[0]) * 180) / Math.PI;
      const want = typeof asked === "number" ? Math.max(0, asked) : asked.length;
      const spots: PodSpot[] = typeof asked === "number"
        ? podSpots(Math.max(want, list.length), outward)
        : asked.map((corner) => ({ corner, inset: 0 }));
      while (list.length < want) {
        const e = entry(hex, list.length, spots[list.length] as PodSpot);
        list.push(e);
        onShown(e.pod, hex, true);
      }
      list.forEach((e, i) => {
        const on = i < want;
        if (on) {
          e.pod.group.position.copy(e.home);
          e.pod.group.rotation.set(0, e.turn, 0);
          e.pod.group.scale.setScalar(1);
          e.pod.setOpen(false, true);
        }
        if (e.pod.group.visible !== on) {
          e.pod.group.visible = on;
          onShown(e.pod, hex, on);
        }
      });
      here.count = want;
      lying.set(hex, here);
    }
  }

  const shown = (hex: string): PodEntry[] => {
    const here = lying.get(hex);
    return here ? here.made.slice(0, here.count) : [];
  };
  return {
    group,
    set,
    skin,
    count: (hex) => lying.get(hex)?.count ?? 0,
    entries: shown,
    top: (hex) => shown(hex).at(-1) ?? null,
    update(dt) {
      for (const here of lying.values()) {
        for (const e of here.made) if (e.pod.group.visible) e.pod.update(dt);
      }
    },
    dispose() {
      for (const here of lying.values()) {
        for (const e of here.made) e.pod.dispose();
      }
      for (const t of Object.values(skin)) t.dispose();
    },
  };
}
