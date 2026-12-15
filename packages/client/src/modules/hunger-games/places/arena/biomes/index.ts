import { makeForest } from "./forest/index.ts";
import { makeLagoon } from "./lagoon.ts";
import { makeMountains } from "./mountains.ts";
import { makePaved } from "./paved.ts";
import type { Biome, BiomeEnv } from "./types.ts";

export { FOREST, makeForest, type ForestBiomeOptions } from "./forest/index.ts";
export { LAGOON, makeLagoon, type LagoonBiomeOptions } from "./lagoon.ts";
export { MOUNTAINS, makeMountains, type MountainsBiomeOptions } from "./mountains.ts";
export { makePaved } from "./paved.ts";
export type { Biome, BiomeEnv, BiomeHour } from "./types.ts";

/** Registry of single-hex arena biomes by kind. */
export const BIOMES: Readonly<Record<string, (env: BiomeEnv) => Biome>> = {
  paved: makePaved,
  lagoon: makeLagoon,
  mountains: makeMountains,
  forest: makeForest,
};

/** Builds a single-hex biome matching `env.options.kind`. */
export function makeBiome(env: BiomeEnv): Biome {
  const make = BIOMES[env.options.kind];
  if (!make) throw new Error(`no biome called "${env.options.kind}": there are ${Object.keys(BIOMES).join(", ")}`);
  return make(env);
}
