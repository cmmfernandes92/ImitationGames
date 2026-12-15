import { LOOKS, type Look, type LookId } from "../../../../../cast/looks.ts";
import { merge, type Loose } from "../../../../../stage/kit/recipes/layout-util.ts";
import type { PolishedFloorOptions } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import { CORNERS, RING, slotSize, type CornerIndex, type RingSlot, type SlotIndex } from "../../../board/recipes/slots.ts";
import { BIOMES } from "./index.ts";

/**
 * Single-hex layout defaults, resolution, and validation for full-size individual hex views.
 * Orbs validate against client `LOOKS` (or an explicit `look` supplied from the cast).
 */

export interface HexTimeEntry {
  readonly key: string;
  readonly sun: {
    readonly azimuth: number;
    readonly elevation: number;
    readonly color: string;
    readonly intensity: number;
    readonly size: number;
  };
  readonly sky: {
    readonly zenith: string;
    readonly horizon: string;
    readonly ground: string;
    readonly gain: number;
    readonly glow: number;
    readonly stars: number;
  };
  readonly hemi: {
    readonly sky: string;
    readonly ground: string;
    readonly intensity: number;
  };
  readonly env: number;
  readonly fog: number;
  readonly fogColor?: string | null;
  readonly exposure: number;
  readonly lamps: number;
}

export interface HexOrbSpec {
  readonly id?: string;
  readonly character?: LookId;
  readonly look?: Look;
  readonly slot: SlotIndex;
}

export interface ResolvedHexOrb {
  readonly id: string;
  readonly character?: LookId;
  readonly look?: Look;
  readonly slot: SlotIndex;
}

export interface HexCornucopiaSpec {
  readonly size: "max" | number;
  readonly margin: number;
  readonly faces: RingSlot;
  readonly corner: CornerIndex | null;
  readonly glow: number;
}

export interface HexLayout {
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly hex: {
    readonly size: number;
    readonly border: { readonly width: number; readonly lift: number; readonly glow?: number };
    readonly paving: PolishedFloorOptions;
    readonly surround: { readonly color: string; readonly radius: number };
  };
  readonly biome: { readonly kind: string; readonly [key: string]: unknown };
  readonly cornucopia: HexCornucopiaSpec | null;
  readonly orbs: readonly ResolvedHexOrb[];
  readonly orb: { readonly radius: number; readonly looks: "centre" | "out" | "camera" };
  readonly pods: { readonly corners: readonly CornerIndex[]; readonly size: number; readonly faces: "in" | "out" };
  readonly time: string;
  readonly times: Readonly<Record<string, HexTimeEntry>>;
  readonly post: {
    readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
    readonly grade: { readonly vignette: number; readonly grain: number };
  };
  readonly camera: { readonly fov: number; readonly limits?: Readonly<Record<string, unknown>> };
  readonly labels: Readonly<Record<string, string>>;
}

export type HexLayoutSource = Loose<Omit<HexLayout, "orbs" | "biome" | "cornucopia" | "times">> & {
  readonly biome?: { readonly kind?: string; readonly [key: string]: unknown };
  readonly cornucopia?: Partial<HexCornucopiaSpec> | null;
  readonly orbs?: readonly HexOrbSpec[];
  readonly times?: Readonly<Record<string, Loose<HexTimeEntry>>>;
};

/** Default single-hex layout, shared as the lighting/paving base for the full arena field. */
export const HEX_DEFAULTS: HexLayout = {
  name: "hex",
  title: "A hex",
  seed: 7,
  hex: {
    size: 7.5,
    border: { width: 0.045, lift: 0.006 },
    paving: {
      tile: 2.5,
      origin: [1.25, 0],
      joint: 0.0025,
      bevel: 0.003,
      tint: [56, 54, 52],
      stone: { veins: 2.6, mottle: 0.8, speckle: 0.5 },
      texture: 3.4,
      vary: 0.07,
      roughness: 0.32,
      relief: 0.14,
      polish: 0.55,
      colour: 0.5,
      f0: 0.06,
      blur: 0.08,
      haze: 0.2,
      sheen: 1.2,
      ambient: { gain: 0 },
      env: { diffuse: 0.7, specular: 0 },
    },
    surround: { color: "#5a5446", radius: 320 },
  },
  biome: { kind: "paved" },
  cornucopia: { size: "max", margin: 0.02, faces: 5, corner: null, glow: 0 },
  orbs: [],
  orb: { radius: 0.25, looks: "centre" },
  pods: { corners: [1, 2, 3, 4, 5, 6], size: 0.45, faces: "in" },
  time: "day",
  times: {
    morning: {
      key: "M",
      sun: { azimuth: 78, elevation: 13, color: "#ffc893", intensity: 2.6, size: 0.035 },
      sky: { zenith: "#2f74e0", horizon: "#ffc79a", ground: "#5f5648", gain: 1.5, glow: 1.3, stars: 0 },
      hemi: { sky: "#b9cdf2", ground: "#7a6450", intensity: 0.5 },
      env: 0.75,
      fog: 0.011,
      exposure: 1,
      lamps: 1,
    },
    day: {
      key: "D",
      sun: { azimuth: 142, elevation: 54, color: "#fff2de", intensity: 3.3, size: 0.03 },
      sky: { zenith: "#0f55dc", horizon: "#9cc6f8", ground: "#655d4e", gain: 1.4, glow: 1, stars: 0 },
      hemi: { sky: "#bcd4ff", ground: "#6e6250", intensity: 0.6 },
      env: 0.9,
      fog: 0.006,
      exposure: 1,
      lamps: 0.8,
    },
    dusk: {
      key: "U",
      sun: { azimuth: 268, elevation: 6, color: "#ff7f3e", intensity: 2.2, size: 0.04 },
      sky: { zenith: "#232a80", horizon: "#ff8546", ground: "#3c3230", gain: 1.4, glow: 1.6, stars: 0.06 },
      hemi: { sky: "#6f62a8", ground: "#4a362c", intensity: 0.34 },
      env: 0.65,
      fog: 0.012,
      exposure: 1.05,
      lamps: 1.25,
    },
    night: {
      key: "N",
      sun: { azimuth: 205, elevation: 46, color: "#a9c0ff", intensity: 0.55, size: 0.022 },
      sky: { zenith: "#03050d", horizon: "#111c38", ground: "#07090f", gain: 1, glow: 0.5, stars: 1 },
      hemi: { sky: "#26355c", ground: "#0b0c12", intensity: 0.3 },
      env: 0.55,
      fog: 0.01,
      exposure: 1.15,
      lamps: 1.5,
    },
  },
  post: { bloom: { strength: 0.16, radius: 0.5, threshold: 1.15 }, grade: { vignette: 0.35, grain: 0.02 } },
  camera: { fov: 34 },
  labels: { home: "the hex", cornucopia: "the Cornucopia", inside: "from inside", tribute: "the tribute", low: "from the edge", above: "from above" },
};

/** Resolves a partial hex layout against `HEX_DEFAULTS` and validates biome, time, cornucopia, pods, and orbs. */
export function resolveHex(source: HexLayoutSource = {}): HexLayout {
  const L = merge(structuredClone(HEX_DEFAULTS), structuredClone(source) as Loose<HexLayout>) as HexLayout;
  const resolved: HexLayout = source.cornucopia === null ? { ...L, cornucopia: null } : L;
  if (!BIOMES[resolved.biome.kind]) throw new Error(`hex "${resolved.name}": no biome called "${resolved.biome.kind}"`);
  if (!["centre", "out", "camera"].includes(resolved.orb.looks)) throw new Error(`hex "${resolved.name}": an orb cannot look "${resolved.orb.looks}"`);
  if (!resolved.times[resolved.time]) throw new Error(`hex "${resolved.name}": no time called "${resolved.time}"`);
  if (resolved.cornucopia && !RING.includes(resolved.cornucopia.faces)) {
    throw new Error(`hex "${resolved.name}": the Cornucopia faces slot ${resolved.cornucopia.faces}, which is not a ring slot`);
  }
  if (resolved.cornucopia && resolved.cornucopia.corner != null && !CORNERS.includes(resolved.cornucopia.corner)) {
    throw new Error(`hex "${resolved.name}": the Cornucopia faces corner ${resolved.cornucopia.corner}; corners are 1–6`);
  }
  for (const c of resolved.pods.corners) if (!CORNERS.includes(c)) throw new Error(`hex "${resolved.name}": no corner ${c}`);
  const orbs: ResolvedHexOrb[] = (source.orbs ?? resolved.orbs).map((o, i) => ({ ...o, id: o.id ?? `t${i + 1}` }));
  checkOrbs(resolved, orbs);
  return { ...resolved, orbs };
}

/** Validates orb slot assignments and look/character names against client `LOOKS`. */
export function checkOrbs(L: Pick<HexLayout, "name" | "cornucopia">, orbs: readonly ResolvedHexOrb[]): void {
  const held = new Set<number>();
  const seen = new Set<string>();
  for (const o of orbs) {
    if (!o.look && (!o.character || !(o.character in LOOKS))) {
      throw new Error(`hex "${L.name}": unknown character "${String(o.character)}"`);
    }
    if (o.slot !== 0 && !RING.includes(o.slot)) {
      throw new Error(`hex "${L.name}": ${o.id} is in slot ${o.slot}; slots are 0 (centre) and 1–6 (ring)`);
    }
    if (o.slot === 0 && L.cornucopia) {
      throw new Error(`hex "${L.name}": ${o.id} is in the centre slot, which the Cornucopia holds`);
    }
    if (held.has(o.slot)) throw new Error(`hex "${L.name}": two orbs in slot ${o.slot}`);
    if (seen.has(o.id)) throw new Error(`hex "${L.name}": the id "${o.id}" is used twice`);
    held.add(o.slot);
    seen.add(o.id);
  }
}

/** Returns non-fatal warnings for orb/pod clearance and Cornucopia slot fit. */
export function checkHex(L: HexLayout, slack: number | null = null): string[] {
  const warn: string[] = [];
  const slot = slotSize(L.hex.size);
  const flats = slot * Math.sqrt(3);
  if (L.orb.radius * 2 > flats * 0.9) {
    warn.push(`orb.radius: an orb ${(L.orb.radius * 2).toFixed(2)} m across barely fits a slot ${flats.toFixed(2)} m wide`);
  }
  if (L.pods.size * 0.64 > slot) warn.push("pods.size: a pod is wider than its corner");
  if (slack !== null && slack < -1e-3) warn.push(`cornucopia: it reaches ${(-slack).toFixed(2)} m out of the centre slot`);
  return warn;
}
