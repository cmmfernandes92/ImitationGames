import type { SectorId } from "@ig/hunger-games/contract";
import { LOOKS, type Look, type LookId } from "../../../../../cast/looks.ts";
import type { HexFogLook } from "../../../../../stage/kit/hex-fog/hex-fog.ts";
import { merge, type Loose } from "../../../../../stage/kit/recipes/layout-util.ts";
import type { PolishedFloorOptions } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import { SECTORS } from "../../../board/geometry.ts";
import type { CornerIndex, RingSlot, SlotIndex } from "../../../board/recipes/slots.ts";
import { HEX_DEFAULTS, type HexTimeEntry } from "../biomes/layout.ts";
import type { PlinthOptions } from "../plinth.ts";
import type { ApronStoneOptions } from "./apron.ts";
import type { MuttationsOptions } from "./muttations.ts";
import type { ScreenOptions } from "./screen.ts";

/**
 * Full-size arena field layout defaults, types, and resolution. Orbs validate against client `LOOKS` or explicit
 * `Look` values supplied from the cast.
 */

export interface FieldPictureSpec {
  readonly url: string;
  /** Normalised horizontal position `[0..1]` of the sun in the equirectangular HDR. */
  readonly sunAt: number;
  readonly gain?: number;
  readonly sun?: number;
  readonly tint?: string;
  readonly low?: number;
}

export interface FieldTimeEntry extends HexTimeEntry {
  readonly picture?: FieldPictureSpec;
  readonly dome?: number;
  readonly glint?: number;
}

export interface FieldSectorSpec {
  readonly kind: string;
  readonly [key: string]: unknown;
}

export interface FieldOrbSpec {
  readonly id?: string;
  readonly character?: LookId;
  readonly look?: Look;
  readonly hex: string;
  readonly slot: SlotIndex;
  readonly alive?: boolean;
}

export interface FieldScreenSpec extends ScreenOptions {
  readonly margin: number;
  readonly auto: boolean;
  readonly plate?: ApronStoneOptions;
}

export interface FieldCornucopiaSpec {
  readonly size: "max" | number;
  readonly margin: number;
  readonly corner: CornerIndex | null;
  readonly faces?: RingSlot;
  readonly glow: number;
  readonly floor?: PlinthOptions & { readonly inset?: number };
}

export interface FieldLayout {
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly hex: {
    readonly size: number;
    readonly border: { readonly width: number; readonly lift: number; readonly glow: number; readonly under: number };
    readonly surround: { readonly color: string; readonly radius: number };
  };
  readonly paving: PolishedFloorOptions;
  readonly sectors: Readonly<Record<SectorId, FieldSectorSpec>>;
  readonly focus: "all" | readonly SectorId[];
  readonly cornucopia: FieldCornucopiaSpec;
  readonly pods: { readonly corners: readonly CornerIndex[]; readonly size: number };
  readonly orbs: "auto" | readonly FieldOrbSpec[];
  readonly orb: { readonly radius: number };
  readonly tiers: {
    readonly minor: number | null;
    readonly margin: number;
    readonly orb: { readonly full: number; readonly mid: number };
    readonly shadows: { readonly near: number; readonly far: number };
  };
  readonly screen: FieldScreenSpec | null;
  readonly closure?: HexFogLook;
  readonly muttations?: Omit<MuttationsOptions, "onSting">;
  readonly time: string;
  readonly times: Readonly<Record<string, FieldTimeEntry>>;
  readonly post: {
    readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
    readonly grade: { readonly vignette: number; readonly grain: number };
  };
  readonly camera: { readonly fov: number; readonly limits?: Readonly<Record<string, unknown>> };
  readonly labels: Readonly<Record<string, string>>;
}

export type FieldLayoutSource = Loose<Omit<FieldLayout, "sectors" | "focus" | "orbs" | "screen" | "times" | "cornucopia" | "closure" | "muttations">> & {
  readonly sectors?: Readonly<Partial<Record<SectorId, FieldSectorSpec>>>;
  readonly focus?: "all" | SectorId | readonly SectorId[];
  readonly orbs?: "auto" | readonly FieldOrbSpec[];
  readonly screen?: (Partial<FieldScreenSpec> & { readonly radius: number }) | null;
  readonly cornucopia?: Partial<FieldCornucopiaSpec>;
  readonly closure?: HexFogLook;
  readonly muttations?: Omit<MuttationsOptions, "onSting">;
  readonly times?: Readonly<Record<string, Loose<FieldTimeEntry>>>;
};

const H = HEX_DEFAULTS;

/** Default full-size arena field layout. */
export const BOARD_DEFAULTS: FieldLayout = {
  name: "field",
  title: "The arena",
  seed: 7,
  hex: { size: 7.5, border: { width: 0.085, lift: 0.006, glow: 0.5, under: 0.4 }, surround: { color: "#4f4a3e", radius: 360 } },
  paving: structuredClone(H.hex.paving),
  sectors: Object.fromEntries(SECTORS.map((s) => [s, { kind: "plain" }])) as Record<SectorId, FieldSectorSpec>,
  focus: "all",
  cornucopia: {
    size: "max",
    margin: 0.02,
    corner: 4,
    glow: 0,
    floor: {
      rise: 0.07,
      trim: { width: 0.022, color: "#d2a05a" },
      stone: { tint: [72, 11, 16], pale: [150, 42, 36], dark: [24, 3, 7] },
      cracks: { color: [226, 128, 98] },
    },
  },
  pods: { corners: [1, 2, 3, 4, 5, 6], size: 0.45 },
  orbs: "auto",
  orb: { radius: 0.25 },
  tiers: { minor: null, margin: 5, orb: { full: 160, mid: 30 }, shadows: { near: 3, far: 12 } },
  screen: null,
  time: "day",
  times: merge(structuredClone(H.times), {
    morning: { sun: { azimuth: 60, elevation: 16, intensity: 5.6 }, hemi: { intensity: 0.45 }, env: 0.4, fog: 0.004 },
    day: {
      sun: { azimuth: 296, elevation: 27, color: "#ffc98c", intensity: 7.2 },
      sky: { zenith: "#1c56c6", horizon: "#9dbfe8", gain: 1.1 },
      hemi: { sky: "#b8c4e0", ground: "#8a6a48", intensity: 0.55 },
      env: 0.3,
      fog: 0.0035,
      exposure: 1.08,
    },
    dusk: {
      sun: { azimuth: 284, elevation: 9, color: "#ffb07a", intensity: 3.5 },
      hemi: { sky: "#8a96e0", intensity: 1 },
      env: 0.3,
      exposure: 1.3,
      fogColor: "#4f4560",
      fog: 0.005,
    },
    night: { sun: { azimuth: 300, elevation: 42, intensity: 3 }, hemi: { intensity: 0.8 }, exposure: 1.35, fog: 0.004 },
  }) as Record<string, FieldTimeEntry>,
  post: structuredClone(H.post),
  camera: { fov: 34 },
  labels: {
    home: "the arena",
    sector: "the sector",
    horn: "from the horn",
    landmark: "the landmark",
    middle: "the middle",
    inner: "by the horn",
    above: "from above",
    sunward: "toward the sun",
  },
};

/** Resolves a partial field layout against `BOARD_DEFAULTS` and validates sectors, focus, time, and orbs. */
export function resolveBoard(source: FieldLayoutSource = {}): FieldLayout {
  const L = merge(structuredClone(BOARD_DEFAULTS), structuredClone(source) as Loose<FieldLayout>) as FieldLayout;
  for (const s of SECTORS) {
    if (!L.sectors[s]?.kind) throw new Error(`field "${L.name}": sector ${s} has no look`);
  }
  const focus: "all" | readonly SectorId[] = L.focus === "all" ? "all" : ([] as SectorId[]).concat(L.focus);
  for (const f of focus === "all" ? [] : focus) {
    if (!SECTORS.includes(f)) throw new Error(`field "${L.name}": no sector "${f}" to focus on`);
  }
  if (!L.times[L.time]) throw new Error(`field "${L.name}": no time called "${L.time}"`);
  const orbs = source.orbs !== undefined ? source.orbs : L.orbs;
  if (Array.isArray(orbs)) {
    for (const o of orbs) {
      if (!o.look && (!o.character || !(o.character in LOOKS))) {
        throw new Error(`field "${L.name}": unknown character "${String(o.character)}"`);
      }
    }
  }
  return { ...L, focus, orbs };
}
