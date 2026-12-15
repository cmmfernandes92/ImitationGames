import type * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hexInset, slotOffset, SLOTS } from "./slots.ts";

/**
 * Pure collecting and merging half of `sector-plots.ts` (ADR 31): groups prop geometries by hex, detail layer
 * (`major` | `minor`), clear-disc slot (`fixed` or `slot <n>`), and any material key `M`, then merges each bin.
 */

export type PlotLayer = "major" | "minor";

export interface PlotHex {
  readonly key: string;
  readonly centre: readonly [number, number];
}

export interface SectorPlotsOptions {
  readonly hexes: readonly PlotHex[];
  /** Hex circumradius in the collector's coordinate frame (metres). */
  readonly size: number;
  /** Radius of each slot's clear disc in the same frame (metres). */
  readonly clear: number;
}

export interface SectorPlotAddOptions {
  readonly layer?: PlotLayer;
  /** Horizontal footprint radius of the prop (metres) for slot clear-disc testing. */
  readonly reach?: number;
  readonly shadow?: boolean;
}

/** One merged prop bin ready to be wrapped into a mesh or serialized by a bake recipe. */
export interface MergedPlotBin<M> {
  readonly hex: string;
  readonly layer: PlotLayer;
  /** `"fixed"` or `"slot <n>"`. */
  readonly group: string;
  readonly slot: number | null;
  readonly material: M;
  readonly geometry: THREE.BufferGeometry;
  readonly shadow: boolean;
}

export interface SectorPlotCollector<M> {
  hexOf(x: number, z: number): PlotHex | null;
  room(x: number, z: number): number;
  add(
    x: number,
    z: number,
    material: M,
    geometry: THREE.BufferGeometry,
    options?: SectorPlotAddOptions,
  ): { readonly hex: string; readonly slot: number | null } | null;
  /** Merges every collected bin in insertion order, disposing source geometries and emptying the bins. */
  merge(label?: (material: M) => string): MergedPlotBin<M>[];
}

const LAYERS: readonly PlotLayer[] = ["major", "minor"];

/** Pure collector and geometry merger for one sector, parameterised by any material key `M`. */
export function collectSectorPlots<M>({ hexes, size, clear }: SectorPlotsOptions): SectorPlotCollector<M> {
  const offsets = SLOTS.map((s) => slotOffset(s, size));
  type MaterialBin = Map<M, { list: THREE.BufferGeometry[]; shadow: boolean }>;
  const bins = new Map<string, Record<PlotLayer, Map<string, MaterialBin>>>(
    hexes.map((h) => [h.key, { major: new Map(), minor: new Map() }]),
  );

  const hexOf = (x: number, z: number): PlotHex | null => {
    let best: PlotHex | null = null;
    let most = -1e-6;
    for (const h of hexes) {
      const i = hexInset(x - h.centre[0], z - h.centre[1], size);
      if (i > most) {
        most = i;
        best = h;
      }
    }
    return best;
  };
  const room = (x: number, z: number): number => {
    let least = Infinity;
    for (const h of hexes) {
      for (const [ox, oz] of offsets) {
        least = Math.min(least, Math.hypot(x - h.centre[0] - ox, z - h.centre[1] - oz));
      }
    }
    return least - clear;
  };

  return {
    hexOf,
    room,
    add(x, z, material, geometry, { layer = "minor", reach = 0, shadow = true } = {}) {
      const h = hexOf(x, z);
      if (!h) {
        geometry.dispose();
        return null;
      }
      let slot: number | null = null;
      for (let s = 0; s < offsets.length && slot == null; s++) {
        const off = offsets[s] as [number, number];
        if (Math.hypot(x - h.centre[0] - off[0], z - h.centre[1] - off[1]) < clear + reach) slot = s;
      }
      const name = slot == null ? "fixed" : `slot ${slot}`;
      const layers = (bins.get(h.key) as Record<PlotLayer, Map<string, MaterialBin>>)[layer];
      let bin = layers.get(name);
      if (!bin) {
        bin = new Map();
        layers.set(name, bin);
      }
      let entry = bin.get(material);
      if (!entry) {
        entry = { list: [], shadow };
        bin.set(material, entry);
      }
      entry.list.push(geometry);
      return { hex: h.key, slot };
    },
    merge(label = (m) => String(m)) {
      const out: MergedPlotBin<M>[] = [];
      for (const [key, layers] of bins) {
        for (const layer of LAYERS) {
          for (const [name, bin] of layers[layer]) {
            const slot = name === "fixed" ? null : Number(name.slice(5));
            for (const [material, { list, shadow }] of bin) {
              const same = list.some((one) => !one.index) ? list.map((one) => (one.index ? one.toNonIndexed() : one)) : list;
              const merged = mergeGeometries(same);
              if (!merged) throw new Error(`plots: the things of "${label(material)}" in ${name} of ${key} do not share one set of attributes`);
              for (const one of new Set([...list, ...same])) one.dispose();
              out.push({ hex: key, layer, group: name, slot, material, geometry: merged, shadow });
            }
          }
          layers[layer].clear();
        }
      }
      return out;
    },
  };
}
