import { matchLog } from "@ig/core/application";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/index.ts";
import { hungerGamesDescriber } from "../src/presentation/index.ts";
import { play } from "./harness.ts";

/**
 * A regression guard: two seeds' whole txt logs, kept as files. Any change to the rules, the phases, scripted play,
 * the RNG or the log's wording shows up here as a diff. After a deliberate change, update them with
 * `npx vitest run -u` and read the diff.
 */
describe("golden match logs", () => {
  const describeEvent = hungerGamesDescriber(parseConfig({}));
  for (const seed of ["golden", "golden-2"]) {
    it(`seed '${seed}' plays out exactly as recorded`, async () => {
      const { events } = await play({ seed });
      await expect(`${matchLog(events, describeEvent).join("\n")}\n`).toMatchFileSnapshot(`__snapshots__/${seed}.txt`);
    });
  }
});
