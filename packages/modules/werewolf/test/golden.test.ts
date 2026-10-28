import { matchLog } from "@ig/core/application";
import { describe, expect, it } from "vitest";
import { describeWerewolfEvent } from "../src/presentation/index.ts";
import { play } from "./harness.ts";

/**
 * A regression guard: one seed's whole txt log, kept as a file. Any change to rules, phases,
 * scripted play, the RNG or the log's wording shows up here as a diff.
 * After a deliberate change, update it with `npx vitest run -u` and read the diff.
 */
describe("golden match log", () => {
  it("seed 'golden' plays out exactly as recorded", async () => {
    const { events } = await play({ seed: "golden", episodeId: "golden" });
    await expect(`${matchLog(events, describeWerewolfEvent).join("\n")}\n`).toMatchFileSnapshot("__snapshots__/golden.txt");
  });
});
