import { z } from "zod";
import { ROLE_IDS } from "./roles.ts";

const count = z.number().int().min(0);

export const configSchema = z
  .object({
    roleMix: z
      .object({
        wolf: count.min(1),
        seer: count.max(1),
        doctor: count.max(1).default(0),
        /** Not in the default mix: a config asks for one (docs/games/werewolf/design.md). */
        jester: count.max(1).default(0),
        villager: count,
      })
      .strict()
      .default({ wolf: 2, seer: 1, doctor: 1, jester: 0, villager: 4 }),
    /** Roles pinned to contestants, for example `{ opus: "seer" }`. */
    pins: z.record(z.string(), z.enum(ROLE_IDS)).default({}),
    /** Roles pinned to seats, for example `{ "haiku-3": "jester" }`: for casts where one contestant has several seats. */
    seatPins: z.record(z.string(), z.enum(ROLE_IDS)).default({}),
    caps: z
      .object({
        /** Bidding rounds per day discussion, one speaker per round. */
        discussionRounds: z.number().int().min(1).default(3),
        /** Messages each wolf sends in a wolf meeting. */
        wolfMessagesPerWolf: z.number().int().min(0).default(2),
      })
      .strict()
      .default({ discussionRounds: 3, wolfMessagesPerWolf: 2 }),
  })
  .strict();

export type WerewolfConfig = z.output<typeof configSchema>;

export function parseConfig(input: unknown): WerewolfConfig {
  return configSchema.parse(input ?? {});
}
