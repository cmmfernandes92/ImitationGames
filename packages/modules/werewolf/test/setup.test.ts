import { createRng } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { parseConfig, setup, type WerewolfEvent } from "../src/index.ts";
import { ofType, PINNED, play, SEATS } from "./harness.ts";

const deal = (seed: string, config: unknown = {}) => setup(parseConfig(config), SEATS, createRng(seed));

const rolesOf = (emissions: ReturnType<typeof deal>) =>
  Object.fromEntries(
    emissions
      .map((e) => e.event)
      .filter((e): e is Extract<WerewolfEvent, { type: "role_assigned" }> => e.type === "role_assigned")
      .map((e) => [e.seat, e.role]),
  );

describe("setup", () => {
  it("[WW1-SETUP-1] deals 2 wolves, 1 seer and 5 villagers to 8 seats", () => {
    for (let i = 0; i < 200; i++) {
      const roles = Object.values(rolesOf(deal(`deal-${i}`)));
      expect(roles).toHaveLength(8);
      expect(roles.filter((r) => r === "wolf")).toHaveLength(2);
      expect(roles.filter((r) => r === "seer")).toHaveLength(1);
      expect(roles.filter((r) => r === "villager")).toHaveLength(5);
    }
  });

  it("[WW1-SETUP-2] deals from the seed: the same seed deals the same roles, different seeds vary", () => {
    expect(rolesOf(deal("same"))).toEqual(rolesOf(deal("same")));
    const deals = new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(rolesOf(deal(`vary-${i}`)))));
    expect(deals.size).toBeGreaterThan(40);
  });

  it("[WW1-SETUP-2] honours pins and deals the rest at random", () => {
    for (let i = 0; i < 50; i++) {
      const roles = rolesOf(deal(`pins-${i}`, PINNED));
      expect(roles).toMatchObject({ akela: "wolf", fenrir: "wolf", lupin: "seer" });
      expect(Object.values(roles).filter((r) => r === "villager")).toHaveLength(5);
    }
  });

  it("[WW1-SETUP-2] rejects pins that don't fit and mixes that don't match the seats", () => {
    expect(() => deal("x", { pins: { akela: "wolf", fenrir: "wolf", lupin: "wolf" } })).toThrow(/doesn't fit/);
    expect(() => deal("x", { pins: { nobody: "seer" } })).toThrow(/has no seat/);
    expect(() => deal("x", { roleMix: { wolf: 2, seer: 1, villager: 4 } })).toThrow(/7 roles but there are 8 seats/);
  });

  it("rejects configs the rules don't allow", () => {
    expect(() => parseConfig({ doctor: true })).toThrow();
    expect(() => parseConfig({ roleMix: { wolf: 0, seer: 1, villager: 7 } })).toThrow();
    expect(() => parseConfig({ roleMix: { wolf: 2, seer: 2, villager: 4 } })).toThrow();
    expect(() => parseConfig({ caps: { discussionRounds: 0 } })).toThrow();
    expect(parseConfig(undefined).caps).toEqual({ discussionRounds: 3, wolfMessagesPerWolf: 2 });
  });

  it("[WW1-SETUP-3] each seat learns its own role privately; the wolves learn each other", async () => {
    const { events } = await play({ config: PINNED });
    for (const e of ofType(events, "role_assigned")) {
      expect(e.audience).toEqual({ seats: [e.event.seat], spectator: true });
    }
    const [pack] = ofType(events, "wolf_pack");
    expect(pack?.event.wolves).toEqual(["akela", "fenrir"]);
    expect(pack?.audience).toEqual({ seats: ["akela", "fenrir"], spectator: true });
  });
});
