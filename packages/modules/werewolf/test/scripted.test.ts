import { seatView } from "@ig/core/application";
import { describe, expect, it } from "vitest";
import { readView } from "../src/scripted/index.ts";
import { ofType, PINNED, play } from "./harness.ts";

describe("scripted players", () => {
  it("know only what their seat's view tells them", async () => {
    const { events } = await play({ config: PINNED, seed: "know" });
    const villager = readView(seatView(events, "ghost"));
    expect(villager.role).toBe("villager");
    expect(villager.pack).toEqual([]);
    expect(villager.results).toEqual([]);
    const wolf = readView(seatView(events, "akela"));
    expect(wolf.pack).toEqual(["akela", "fenrir"]);
  });

  it("read seer claims and accusations from public speech", async () => {
    // Make the seer check a wolf on night 1 and survive it, so it claims on day 1.
    const { events } = await play({
      config: PINNED,
      overrides: {
        inspect: () => ({ reasoning: "", target: "akela", aside: "" }),
        kill: () => ({ reasoning: "", target: "lobo", aside: "" }),
      },
    });
    const claim = ofType(events, "utterance").find((u) => u.event.text.startsWith("I am the seer."));
    expect(claim?.event.seat).toBe("lupin");
    const heard = readView(seatView(events.filter((e) => e.seq <= (claim?.seq ?? 0)), "ghost"));
    expect(heard.claims[0]).toMatchObject({ by: "lupin", target: "akela", isWolf: true });
    expect(heard.accused.get("akela")).toBeGreaterThanOrEqual(1);
  });

  it("make the txt log read like a game: the seer claims and the village acts on it", async () => {
    let claimed = 0;
    let followed = 0;
    for (let i = 0; i < 100; i++) {
      const { events } = await play({ config: PINNED, seed: `story-${i}` });
      const claims = ofType(events, "utterance").filter((u) => u.event.seat === "lupin" && u.event.text.startsWith("I am the seer."));
      if (claims.length === 0) continue;
      claimed++;
      const wolfCall = /checked (\w+): \1 is a wolf/i.exec(claims[0]?.event.text ?? "");
      if (wolfCall && ofType(events, "vote_revealed").some((v) => v.event.target.toLowerCase() === wolfCall[1]?.toLowerCase())) followed++;
    }
    expect(claimed).toBeGreaterThan(30);
    expect(followed).toBeGreaterThan(0);
  });
});
