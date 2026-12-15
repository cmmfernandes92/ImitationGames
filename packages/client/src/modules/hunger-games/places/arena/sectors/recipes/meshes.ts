import type * as THREE from "three";
import type { PlotLayer } from "../../../../board/recipes/plots.ts";
import type { HexRole } from "../../../../board/recipes/sector-frame.ts";

/**
 * Shared plain-data mesh types and attribute packer used by every arena sector geometry bake recipe (ADR 31).
 */

/** Numeric typed arrays carried in buffer geometry attributes and indices. */
export type BakedTypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array;

/** Target hex layer for a baked sector mesh. */
export type SectorMeshLayer = "ground" | PlotLayer | "fx";

/** Serialised `THREE.BufferAttribute` payload: typed array view, item size, and normalized flag. */
export interface BakedAttributeData {
  readonly array: BakedTypedArray;
  readonly itemSize: number;
  readonly normalized: boolean;
}

/** One baked mesh returned by a sector geometry recipe, parameterised by the sector's material key `M`. */
export interface BakedMeshData<M extends string = string> {
  /** Hex key this mesh belongs to, or `null` if it attaches directly to the sector root group. */
  readonly hex: string | null;
  readonly layer: SectorMeshLayer;
  /** Plot group name (`"fixed"` or `"slot <n>"`) for collected props, or `null` for direct layer children. */
  readonly group: string | null;
  /** Slot index for `"slot <n>"` prop groups, or `null` otherwise. */
  readonly slot: number | null;
  readonly material: M;
  readonly name: string;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly renderOrder: number;
  /** Optional local position offset `[x, y, z]` when not already baked into vertex positions. */
  readonly position?: readonly [number, number, number];
  readonly attributes: Readonly<Record<string, BakedAttributeData>>;
  readonly index: BakedAttributeData | null;
}

/** Plain-data hex descriptor passed into a sector geometry recipe. */
export interface SectorRecipeHex {
  readonly key: string;
  readonly role: HexRole;
  readonly centre: readonly [number, number];
}

/** Common plain-data arguments for an arena sector geometry recipe. */
export interface SectorGeometryArgs {
  readonly size: number;
  readonly axis: number;
  readonly seed: number;
  readonly hexes: readonly SectorRecipeHex[];
  readonly neighbours?: { readonly cw: string; readonly ccw: string };
  readonly biome: Readonly<Record<string, unknown>>;
}

/** Extracts all attributes and index from a `THREE.BufferGeometry` as plain typed-array descriptors. */
export function packGeometry(geometry: THREE.BufferGeometry): {
  readonly attributes: Record<string, BakedAttributeData>;
  readonly index: BakedAttributeData | null;
} {
  const attributes: Record<string, BakedAttributeData> = {};
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const a = attr as THREE.BufferAttribute;
    attributes[name] = {
      array: a.array as BakedTypedArray,
      itemSize: a.itemSize,
      normalized: a.normalized,
    };
  }
  const idx = geometry.getIndex();
  const index: BakedAttributeData | null = idx
    ? {
        array: idx.array as BakedTypedArray,
        itemSize: idx.itemSize,
        normalized: idx.normalized,
      }
    : null;
  return { attributes, index };
}
