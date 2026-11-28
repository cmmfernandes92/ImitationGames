import type { Ambience } from "../../stage/place.ts";

/**
 * Werewolf's ambiences: each file is a loop and then a tail (see sound/ambience.ts). The seer's house,
 * the village and the wolves' meeting have one; the other places are silent.
 */
export const AMBIENCE = {
  seer: { url: new URL("./audio/seer.flac", import.meta.url).href, loop: 16 },
  village: { url: new URL("./audio/village.flac", import.meta.url).href, loop: 16 },
  meeting: { url: new URL("./audio/wolf-council.flac", import.meta.url).href, loop: 18 },
} as const satisfies Record<string, Ambience>;
