import { z } from "zod";

/**
 * Every number the rules use, so a match can change one without touching code. Why each rule is as
 * it is: docs/games/hunger-games/design.md. The rule IDs (HG1-…) are in ruleset.ts.
 */

export const TERRAINS = ["plains", "forest", "rocks", "ruin", "water", "cornucopia"] as const;
export type Terrain = (typeof TERRAINS)[number];

export const POD_KINDS = ["food", "medicine", "knife", "spear", "bow", "armour", "trap", "spyglass"] as const;
export type PodKind = (typeof POD_KINDS)[number];

/** A sector's compass id: for engine use and move ids only. Players are told sectors by name (board.ts). */
export const SECTOR_IDS = ["N", "NE", "SE", "S", "SW", "NW"] as const;
export type SectorId = (typeof SECTOR_IDS)[number];

const count = z.number().int().min(0);
const positive = z.number().int().min(1);
const stock = z.partialRecord(z.enum(POD_KINDS), count);
export type StockSpec = z.output<typeof stock>;

const landmark = z
  .object({
    sector: z.enum(SECTOR_IDS),
    terrain: z.enum(TERRAINS),
    hexes: z.number().int().min(1).max(4),
    /** Explicit hex keys ("q,r"), overriding the generated cluster. */
    hexKeys: z.array(z.string()).optional(),
  })
  .strict();
export type LandmarkSpec = z.output<typeof landmark>;

const gamemaker = z
  .object({
    /** Nights with no Gamemaker event. */
    graceDays: count,
    /** From this night at least one sector starts closing every night. */
    guaranteeStartNight: positive,
    /** Every sector is closed by this night. */
    allClosedByNight: positive,
    /** Hearts lost each night on a closed hex, the closing night included. */
    closedHexDamage: count,
    /** Hearts everyone loses each night once every sector is closed. */
    suddenDeathDamage: count,
    /** Days in a row at one place before a tribute is a camper. */
    campThreshold: positive,
    /** Muttation damage on their first night; each later night adds `muttationEscalation`. */
    muttationBaseDamage: count,
    muttationEscalation: count,
    /** Base weights of the nightly pick. */
    weights: z.object({ closure: z.number().min(0), feast: z.number().min(0), nothing: z.number().min(0) }).strict(),
    /** Closure and feast weights grow by this factor per night without a death. */
    escalationPerNight: z.number().min(0),
    /** A closure leans toward the loner's sector: it weighs 1 + this, other open sectors 1. */
    isolationWeight: z.number().min(0),
  })
  .strict();

export const configSchema = z
  .object({
    startHearts: positive,
    maxHearts: positive,
    startFood: count,
    maxFood: positive,
    itemSlots: positive,

    /** Messages each tribute may send in each conversation. */
    talkMessages: positive,
    talkOnDay1: z.boolean(),
    hungerFoodLoss: count,
    starvationDamage: count,

    weaponDamage: z.object({ hands: count, knife: count, spear: count, bow: count }).strict(),
    armourReduction: count,

    foodPodFood: count,
    medicineHearts: count,
    restHeal: count,
    trapDamage: count,
    spyglassBonus: count,

    /** Sight range by the observer's terrain. */
    sight: z.record(z.enum(TERRAINS), count),
    hideTerrains: z.array(z.enum(TERRAINS)),
    /** Terrains whose tributes are seen only from the same hex, unless they speak. */
    concealTerrains: z.array(z.enum(TERRAINS)),

    sprintMaxHexes: positive,

    gamemaker,

    boardRadius: z.literal(3),
    landmarks: z.array(landmark),

    cornucopiaStock: stock,
    /** Each landmark's stock, by sector id; it is dealt across the landmark's hexes. */
    landmarkStocks: z.partialRecord(z.enum(SECTOR_IDS), stock),
    /** What a feast adds to the Cornucopia. */
    feastStock: stock,
    /** What the minor item on a starting hex can be. */
    minorItems: z.array(z.enum(POD_KINDS)).min(1),
    /** Food pods added to each starting hex's pile. */
    ringFood: count,
    /** A safety cap, not a rule: a match still going at the end of this night is aborted as a rules bug. */
    maxDays: positive,

    /** A tribute that kills by attack also scavenges that day. */
    killScavenges: z.boolean(),
    /** A tribute that attacks also scavenges that day, hit or miss. */
    attackScavenges: z.boolean(),
    /** The sponsor parachute each morning. */
    sponsorFood: z.boolean(),
    /** The escape sprint from a closed hex or one that closes tonight. */
    escapeSprint: z.boolean(),
    /** A tribute sees the hearts of every tribute in its sight. */
    heartsInSight: z.boolean(),
    /** With `sponsorFood` off, the briefing still tells players sponsors may send parachutes; the engine sends none then. */
    sponsorsAnnounced: z.boolean(),
  })
  .strict();

export type HungerGamesConfig = z.output<typeof configSchema>;

export const DEFAULT_CONFIG: HungerGamesConfig = {
  startHearts: 3,
  maxHearts: 3,
  startFood: 3,
  maxFood: 3,
  itemSlots: 3,

  talkMessages: 2,
  talkOnDay1: false,
  hungerFoodLoss: 1,
  starvationDamage: 1,

  weaponDamage: { hands: 1, knife: 2, spear: 3, bow: 1 },
  armourReduction: 1,

  foodPodFood: 2,
  medicineHearts: 1,
  restHeal: 1,
  trapDamage: 1,
  spyglassBonus: 1,

  sight: { plains: 1, forest: 1, rocks: 2, ruin: 2, water: 1, cornucopia: 1 },
  hideTerrains: ["forest", "rocks", "ruin"],
  concealTerrains: ["forest"],

  sprintMaxHexes: 2,

  gamemaker: {
    graceDays: 2,
    guaranteeStartNight: 4,
    allClosedByNight: 10,
    closedHexDamage: 1,
    suddenDeathDamage: 1,
    campThreshold: 2,
    muttationBaseDamage: 1,
    muttationEscalation: 1,
    weights: { closure: 2, feast: 1, nothing: 3 },
    escalationPerNight: 0.5,
    isolationWeight: 4,
  },

  boardRadius: 3,
  landmarks: [
    { sector: "N", terrain: "forest", hexes: 3 },
    { sector: "NE", terrain: "rocks", hexes: 3 },
    { sector: "SE", terrain: "water", hexes: 3 },
    { sector: "S", terrain: "plains", hexes: 3 },
    { sector: "SW", terrain: "ruin", hexes: 3 },
    { sector: "NW", terrain: "rocks", hexes: 3 },
  ],

  cornucopiaStock: { spear: 1, bow: 1, knife: 2, armour: 2, food: 3, medicine: 2, trap: 1, spyglass: 1 },
  landmarkStocks: {
    N: { food: 2, bow: 1, trap: 1, medicine: 1 },
    NE: { knife: 1, armour: 1, trap: 1, spyglass: 1 },
    SE: { food: 4, medicine: 1 },
    S: { medicine: 1, spyglass: 1, food: 1 },
    SW: { armour: 1, knife: 1, trap: 1, food: 1 },
    NW: { knife: 1, trap: 1, spyglass: 1, food: 1 },
  },
  feastStock: { food: 3, medicine: 2, knife: 1, armour: 1 },
  minorItems: ["food", "medicine", "trap", "spyglass"],
  ringFood: 1,
  maxDays: 30,

  killScavenges: true,
  attackScavenges: true,
  sponsorFood: true,
  escapeSprint: true,
  heartsInSight: true,
  sponsorsAnnounced: true,
};

type DeepPartial<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
export type HungerGamesConfigInput = DeepPartial<HungerGamesConfig>;

/** Lays a partial config over the defaults (objects merge, arrays and values replace), then checks it. Throws on a config the rules don't allow. */
export function parseConfig(input: unknown): HungerGamesConfig {
  const merged = merge(DEFAULT_CONFIG, input ?? {});
  const config = configSchema.parse(merged);
  if (config.startHearts > config.maxHearts) throw new Error("startHearts cannot be more than maxHearts");
  if (config.startFood > config.maxFood) throw new Error("startFood cannot be more than maxFood");
  if (new Set(config.landmarks.map((l) => l.sector)).size !== config.landmarks.length) throw new Error("one landmark per sector");
  return config;
}

function merge(base: unknown, over: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(over)) return over === undefined ? base : over;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) out[key] = merge(base[key], value);
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
