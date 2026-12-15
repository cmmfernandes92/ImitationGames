import { FOREST_DEFAULTS, makeForest, type ForestOptions } from "./forest.ts";
import { JUNGLE_DEFAULTS, makeJungle, type JungleOptions } from "./jungle.ts";
import type { Landmark, LandmarkOptions } from "./kit.ts";
import { LAGOON_DEFAULTS, makeLagoon, type LagoonOptions } from "./lagoon.ts";
import { makeMountains, MOUNTAINS_DEFAULTS, type MountainsOptions } from "./mountains.ts";
import { makePond, POND_DEFAULTS, type PondOptions } from "./pond.ts";
import { makeRuins, RUINS_DEFAULTS, type RuinsOptions } from "./ruins.ts";

/** Tabletop sector landmark builders keyed by sector biome kind. */
export const LANDMARKS: Readonly<Record<string, (options: LandmarkOptions & Record<string, unknown>) => Landmark>> = {
  forest: makeForest,
  mountains: makeMountains,
  lagoon: makeLagoon,
  jungle: makeJungle,
  ruins: makeRuins,
  pond: makePond,
};

export {
  FOREST_DEFAULTS,
  JUNGLE_DEFAULTS,
  LAGOON_DEFAULTS,
  MOUNTAINS_DEFAULTS,
  POND_DEFAULTS,
  RUINS_DEFAULTS,
  makeForest,
  makeJungle,
  makeLagoon,
  makeMountains,
  makePond,
  makeRuins,
  type ForestOptions,
  type JungleOptions,
  type LagoonOptions,
  type Landmark,
  type LandmarkOptions,
  type MountainsOptions,
  type PondOptions,
  type RuinsOptions,
};
