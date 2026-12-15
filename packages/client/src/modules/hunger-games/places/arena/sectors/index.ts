import { makeForestSector } from "./forest/index.ts";
import { makeJungleSector } from "./jungle/index.ts";
import { makeLagoonSector } from "./lagoon/index.ts";
import { makeMountainsSector } from "./mountains/index.ts";
import { COLOURS, makePlain } from "./plain.ts";
import { makePondSector } from "./pond/index.ts";
import { makeRuinsSector } from "./ruins/index.ts";
import type { Sector, SectorEnv } from "./types.ts";

/**
 * Registry of all six-hex arena sector builders (one biome per sector, plus the flat `plain` stand-in).
 */

export type SectorBuilder = (env: SectorEnv) => Sector;

/** Map of sector biome kind names to their builder functions. */
export const SECTOR_BUILDERS: Readonly<Record<string, SectorBuilder>> = {
  plain: makePlain,
  forest: makeForestSector,
  mountains: makeMountainsSector,
  lagoon: makeLagoonSector,
  jungle: makeJungleSector,
  ruins: makeRuinsSector,
  pond: makePondSector,
};

/** Builds a six-hex sector for `env.biome.kind`. */
export function makeSector(env: SectorEnv): Sector {
  const kind = typeof env.biome.kind === "string" ? env.biome.kind : "";
  const make = SECTOR_BUILDERS[kind];
  if (!make) throw new Error(`no sector builder called "${kind}": there are ${Object.keys(SECTOR_BUILDERS).join(", ")}`);
  return make(env);
}

export { COLOURS, makeForestSector, makeJungleSector, makeLagoonSector, makeMountainsSector, makePlain, makePondSector, makeRuinsSector };
export type { Sector, SectorEnv, SectorHexEntry, SectorHexInput, SectorHour, SectorLayers, SectorTimeContext, SectorUpdate } from "./types.ts";
