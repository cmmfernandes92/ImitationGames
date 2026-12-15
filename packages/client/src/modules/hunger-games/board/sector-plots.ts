import * as THREE from "three";
import {
  collectSectorPlots,
  type MergedPlotBin,
  type PlotHex,
  type PlotLayer,
  type SectorPlotAddOptions,
  type SectorPlotsOptions,
} from "./recipes/sector-plots.ts";

/**
 * Scene-graph half of sector plots: wraps merged plot bins (`recipes/sector-plots.ts`) into per-hex `major`/`minor`
 * layer groups and per-slot visibility groups, and composes `makeSectorPlots` from both halves.
 */

export type { MergedPlotBin, PlotHex, PlotLayer, SectorPlotAddOptions, SectorPlotsOptions };

export interface SectorPlotLayers {
  readonly major: THREE.Group;
  readonly minor: THREE.Group;
}

export interface SectorPlotGroups {
  readonly layers: Map<string, SectorPlotLayers>;
  setTaken(key: string, slots: readonly number[]): void;
  dispose(): void;
}

export interface SectorPlots {
  hexOf(x: number, z: number): PlotHex | null;
  room(x: number, z: number): number;
  add(
    x: number,
    z: number,
    material: THREE.Material,
    geometry: THREE.BufferGeometry,
    options?: SectorPlotAddOptions,
  ): { readonly hex: string; readonly slot: number | null } | null;
  build(): Map<string, SectorPlotLayers>;
  setTaken(key: string, slots: readonly number[]): void;
  dispose(): void;
}

/** Builds per-hex `major`/`minor` groups and slot visibility hooks from pre-merged plot bins. */
export function buildSectorPlotGroups<M>(
  hexKeys: readonly string[],
  bins: readonly MergedPlotBin<M>[],
  materialOf: (key: M) => THREE.Material,
): SectorPlotGroups {
  const out = new Map<string, SectorPlotLayers>();
  const built = new Map<string, { readonly slot: number; readonly group: THREE.Group }[]>();
  const subGroups = new Map<string, Map<string, THREE.Group>>();
  const made: THREE.BufferGeometry[] = [];

  for (const key of hexKeys) {
    const major = new THREE.Group();
    major.name = "major";
    const minor = new THREE.Group();
    minor.name = "minor";
    out.set(key, { major, minor });
    built.set(key, []);
    subGroups.set(key, new Map());
  }

  for (const bin of bins) {
    const layerGroup = out.get(bin.hex)![bin.layer];
    const groupKey = `${bin.layer}:${bin.group}`;
    const byHex = subGroups.get(bin.hex)!;
    let g = byHex.get(groupKey);
    if (!g) {
      g = new THREE.Group();
      g.name = bin.group;
      byHex.set(groupKey, g);
      layerGroup.add(g);
      if (bin.slot !== null) built.get(bin.hex)!.push({ slot: bin.slot, group: g });
    }
    const material = materialOf(bin.material);
    const mesh = new THREE.Mesh(bin.geometry, material);
    mesh.name = `${bin.group} ${material.name}`;
    mesh.castShadow = bin.shadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    made.push(bin.geometry);
  }

  return {
    layers: out,
    setTaken(key, slots) {
      for (const { slot, group } of built.get(key) ?? []) group.visible = !slots.includes(slot);
    },
    dispose() {
      for (const g of made) g.dispose();
    },
  };
}

/** Creates a multi-hex prop collector for one sector, built from `collectSectorPlots` and `buildSectorPlotGroups`. */
export function makeSectorPlots({ hexes, size, clear }: SectorPlotsOptions): SectorPlots {
  const collector = collectSectorPlots<THREE.Material>({ hexes, size, clear });
  const hexKeys = hexes.map((h) => h.key);
  let groups: SectorPlotGroups | null = null;

  return {
    hexOf: collector.hexOf,
    room: collector.room,
    add: collector.add,
    build() {
      const bins = collector.merge((m) => m.name);
      groups = buildSectorPlotGroups(hexKeys, bins, (m) => m);
      return groups.layers;
    },
    setTaken(key, slots) {
      groups?.setTaken(key, slots);
    },
    dispose() {
      groups?.dispose();
    },
  };
}
