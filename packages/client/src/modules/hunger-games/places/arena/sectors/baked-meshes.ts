import * as THREE from "three";
import type { MergedPlotBin } from "../../../board/recipes/sector-plots.ts";
import { buildSectorPlotGroups, type SectorPlotGroups } from "../../../board/sector-plots.ts";
import type { BakedMeshData } from "./recipes/meshes.ts";

/**
 * Shared load-time assembly for baked arena sector geometry (ADR 31): turns `BakedMeshData` arrays into
 * `THREE.BufferGeometry` and `THREE.Mesh` objects inside per-hex layer groups and slot visibility groups,
 * preserving exact scene-graph order, names, shadow flags, and render orders.
 */

/** Per-hex scene-graph layer groups shared by every arena sector. */
export interface SectorHexGroups {
  readonly ground: THREE.Group;
  readonly major: THREE.Group;
  readonly minor: THREE.Group;
  readonly fx: THREE.Group;
}

/** Handle returned by `assembleBakedMeshes` for slot hiding and geometry disposal. */
export interface AssembledBakedMeshes {
  readonly plots: SectorPlotGroups;
  readonly geometries: readonly THREE.BufferGeometry[];
  setTaken(key: string, slots: readonly number[]): void;
  dispose(): void;
}

/** Rebuilds a `THREE.BufferGeometry` from baked typed-array attribute and index views without copying. */
export function unpackGeometry<M extends string>(data: BakedMeshData<M>): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(data.attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(attr.array, attr.itemSize, attr.normalized));
  }
  if (data.index) {
    geometry.setIndex(new THREE.BufferAttribute(data.index.array, data.index.itemSize, data.index.normalized));
  }
  return geometry;
}

function makeDirectMesh<M extends string>(
  item: BakedMeshData<M>,
  materials: Readonly<Record<M, THREE.Material>>,
  owned: THREE.BufferGeometry[],
): THREE.Mesh {
  const geometry = unpackGeometry(item);
  const mesh = new THREE.Mesh(geometry, materials[item.material]);
  mesh.name = item.name;
  mesh.castShadow = item.castShadow;
  mesh.receiveShadow = item.receiveShadow;
  mesh.renderOrder = item.renderOrder;
  if (item.position) mesh.position.set(item.position[0], item.position[1], item.position[2]);
  owned.push(geometry);
  return mesh;
}

/**
 * Instantiates baked meshes into `parts` (and optionally `root` for `hex === null`).
 * Direct meshes listed before the first plot mesh attach before the plot layer groups; plot meshes are assembled
 * through `buildSectorPlotGroups` (with `setTaken` support); direct meshes listed after attach after the plot groups.
 * `onBeforePlots` runs right after pre-plot direct meshes and before plot groups (e.g. for inner-hex paving).
 */
export function assembleBakedMeshes<M extends string>(params: {
  readonly hexKeys: readonly string[];
  readonly meshes: readonly BakedMeshData<M>[];
  readonly materials: Readonly<Record<M, THREE.Material>>;
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
  readonly root?: THREE.Group;
  readonly onBeforePlots?: () => void;
}): AssembledBakedMeshes {
  const { hexKeys, meshes, materials, parts, root, onBeforePlots } = params;
  const owned: THREE.BufferGeometry[] = [];
  const plotBins: MergedPlotBin<M>[] = [];
  const trailing: BakedMeshData<M>[] = [];
  let sawPlot = false;

  const attachDirect = (item: BakedMeshData<M>): void => {
    const mesh = makeDirectMesh(item, materials, owned);
    if (item.hex === null) {
      if (!root) throw new Error(`baked-meshes: mesh "${item.name}" has no hex and no root group`);
      root.add(mesh);
    } else {
      parts.get(item.hex)![item.layer].add(mesh);
    }
  };

  for (const item of meshes) {
    if (item.group !== null && (item.layer === "major" || item.layer === "minor") && item.hex !== null) {
      sawPlot = true;
      plotBins.push({
        hex: item.hex,
        layer: item.layer,
        group: item.group,
        slot: item.slot,
        material: item.material,
        geometry: unpackGeometry(item),
        shadow: item.castShadow,
      });
    } else if (!sawPlot) {
      attachDirect(item);
    } else {
      trailing.push(item);
    }
  }

  onBeforePlots?.();

  const plots = buildSectorPlotGroups(hexKeys, plotBins, (key) => materials[key]);
  for (const [key, layers] of plots.layers) {
    const p = parts.get(key)!;
    p.major.add(layers.major);
    p.minor.add(layers.minor);
  }

  for (const item of trailing) attachDirect(item);

  return {
    plots,
    geometries: owned,
    setTaken(key, slots) {
      plots.setTaken(key, slots);
    },
    dispose() {
      plots.dispose();
      for (const g of owned) g.dispose();
    },
  };
}
