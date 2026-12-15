import type { SectorId } from "@ig/hunger-games/contract";
import type { Look, LookId } from "../../../cast/looks.ts";
import type { Loose } from "../../../stage/kit/recipes/layout-util.ts";
import type { PolishedFloorOptions } from "../../../stage/kit/surfaces/polished-floor.ts";

/** Stand-in ground colours for each biome/sector, shared with map tiles. */
export const SECTOR_COLOURS = {
  forest: "#3f5a2c",
  mountains: "#7a6e60",
  lagoon: "#8a7a3a",
  jungle: "#2f5a34",
  ruins: "#8a7a64",
  pond: "#4d6a4a",
  plain: "#6a6050",
} as const;

/** Named surface kind assigned to a tabletop hex tile. */
export type TerrainKind = "plains" | "forest" | "mountains" | "lagoon" | "jungle" | "ruins" | "pond" | "paved" | "cornucopia";

/** Unresolved tribute miniature placement specification. */
export interface ArenaTributeSpec {
  readonly id?: string;
  readonly character: LookId;
  readonly hex: string;
  /** Optional explicit Look override (used when cast seats supply their own Looks). */
  readonly look?: Look;
}

/** Validated tribute miniature placement with a guaranteed unique `id`. */
export interface ResolvedArenaTribute {
  readonly id: string;
  readonly character: LookId;
  readonly hex: string;
  readonly look?: Look;
}

/** Biome sector specification attached to one compass wedge. */
export interface SectorSpec {
  readonly kind: string;
  readonly [key: string]: unknown;
}

/** Structural and lighting parameters for the Gamemakers' arena table. */
export interface ArenaTableSpec {
  readonly height: number;
  readonly margin: number;
  readonly stone: string;
  readonly slab: number;
  readonly inset: number;
  readonly float: number;
  readonly post: { readonly width: number; readonly depth: number; readonly inset: number };
  readonly apron: { readonly proud: number; readonly slant: number; readonly low: number; readonly gap: number };
  readonly trim: number;
  readonly lamp: { readonly length: number; readonly width: number; readonly back: number };
  readonly pool: { readonly reach: number; readonly color: string; readonly gain: number; readonly feather: number };
}

/** Architectural dimensions for the Gamemakers' hall surrounding the table. */
export interface ArenaHallSpec {
  readonly nave: number;
  readonly back: number;
  readonly front: number;
  readonly height: number;
  readonly pier: { readonly width: number; readonly proud: number; readonly pitch: number; readonly trim: number };
  readonly bay: {
    readonly crimson: number;
    readonly bronze: number;
    readonly board: number;
    readonly joint: number;
    readonly cut: readonly [number, number];
    readonly seam: readonly [number, number];
    readonly lap: number;
  };
  readonly slot: { readonly width: number; readonly from: number; readonly to: number; readonly out: number; readonly inset: number };
  readonly cove: { readonly width: number; readonly drop: number };
  readonly seam: { readonly width: number };
  readonly bench: {
    readonly height: number;
    readonly depth: number;
    readonly gap: number;
    readonly wing: number;
    readonly lamp: number;
    readonly step: { readonly height: number; readonly depth: number };
  };
  readonly niche: {
    readonly width: number;
    readonly depth: number;
    readonly hairline: { readonly width: number; readonly apart: number; readonly from: number; readonly to: number };
  };
  readonly ends: readonly [number, number, number];
  readonly ring: { readonly radius: number; readonly width: number };
  readonly inlay: { readonly ring: number; readonly width: number };
}

/** Complete resolved layout for the Gamemakers' arena room. */
export interface ArenaLayout {
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly board: {
    readonly radius: number;
    readonly hex: number;
    readonly gap: number;
    readonly lift: number;
    readonly slotReach: number;
    readonly terrain: Readonly<Record<string, TerrainKind>>;
    readonly centre: TerrainKind;
    readonly inner: TerrainKind;
  };
  readonly sectors: Readonly<Partial<Record<SectorId, SectorSpec>>>;
  readonly gamemakers?: Readonly<Record<string, unknown>>;
  readonly table: ArenaTableSpec;
  readonly cornucopia: {
    readonly size: number;
    readonly turn: number;
    readonly slotReach: number;
    readonly slotOrder: readonly number[];
  };
  readonly tributes: readonly ResolvedArenaTribute[];
  readonly seats: { readonly first: number; readonly ring: number };
  readonly miniature: { readonly radius: number };
  readonly dome: { readonly pad: number; readonly radius?: number; readonly [key: string]: unknown };
  readonly hall: ArenaHallSpec;
  readonly floor: PolishedFloorOptions;
  readonly light: {
    readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number };
    readonly board: { readonly at: readonly [number, number, number]; readonly color: string; readonly intensity: number; readonly spread: number };
    readonly env: { readonly intensity: number; readonly blur: number; readonly size: number };
    readonly strips: {
      readonly range: number;
      readonly cross: number;
      readonly gain: number;
      readonly glare: number;
      readonly near: number;
      readonly ambient: { readonly color: string; readonly gain: number };
      readonly kinds: Readonly<Record<string, number>>;
    };
    readonly fog: { readonly color: string; readonly density: number };
  };
  readonly post: {
    readonly exposure: number;
    readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
    readonly grade: { readonly vignette: number; readonly grain: number };
    readonly air: { readonly radius: number; readonly gain: number };
  };
  readonly camera: {
    readonly fov: number;
    readonly home?: { readonly position?: readonly [number, number, number]; readonly target?: readonly [number, number, number] };
    readonly limits?: Readonly<Record<string, unknown>>;
  };
  readonly materials: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly labels: { readonly home: string; readonly board: string; readonly cornucopia: string; readonly dome: string };
}

/** Partial arena layout accepted by `resolveArena()`. */
export type ArenaLayoutSource = Loose<Omit<ArenaLayout, "tributes" | "sectors" | "materials" | "dome" | "gamemakers">> & {
  readonly tributes?: readonly ArenaTributeSpec[];
  readonly sectors?: Readonly<Partial<Record<SectorId, SectorSpec>>>;
  readonly materials?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly dome?: Readonly<Record<string, unknown>>;
  readonly gamemakers?: Readonly<Record<string, unknown>>;
};
