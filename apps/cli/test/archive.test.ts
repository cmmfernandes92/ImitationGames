import { describe, expect, it } from "vitest";
import { isOpenAfterEpisodeTo, runEpisode, seatNames } from "@ig/core/application";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { episodesOf } from "../src/archive.ts";

const clock = { now: () => "2026-12-05T12:00:00.000Z" };

describe("a contestant's archive (ADR 15, ADR 27)", async () => {
  const store = createMemoryEventStore();
  await runEpisode({ module: werewolf, episodeId: "ww-1", seed: "archive", seats: FAMOUS_WOLVES, agents: scriptedAgents(FAMOUS_WOLVES, "archive"), store, clock, canon: true });
  await runEpisode({ module: werewolf, episodeId: "ww-2", seed: "other", seats: FAMOUS_WOLVES, agents: scriptedAgents(FAMOUS_WOLVES, "other"), store, clock });
  const seat = FAMOUS_WOLVES[0]!;
  const [episode, ...more] = episodesOf(store, seat.contestantId);

  it("holds only the canon episodes the contestant played", () => {
    expect(episode?.episodeId).toBe("ww-1");
    expect(more).toEqual([]);
  });

  it("ends with the reveal of who was who and the module's result line", () => {
    expect(episode?.rounds.at(-1)?.lines.join("\n")).toContain("Roles revealed");
    expect(episode?.result).toMatch(/won|lost/);
  });

  it("holds exactly the lines of what the seat saw plus what opened after the episode", () => {
    const events = store.readEvents("ww-1");
    const kit = werewolfPromptKit(werewolf.parseConfig({}) as never, FAMOUS_WOLVES.map((s) => s.seatId));
    const names = seatNames(events);
    const expected = events
      .filter((e) => e.event.type !== "reasoning" && isOpenAfterEpisodeTo(e, seat.seatId))
      .flatMap((e) => kit.describe(e, seat.seatId, names) ?? []);
    expect(episode?.rounds.flatMap((r) => r.lines)).toEqual(expected);
    const closed = events.filter((e) => !isOpenAfterEpisodeTo(e, seat.seatId));
    expect(closed.length).toBeGreaterThan(0);
  });
});
