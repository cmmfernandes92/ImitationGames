import { describe, expect, it } from "vitest";
import { BID_LEVELS, parseConfig, RULE_SWITCHES, RULES, rulesText, werewolf } from "../src/index.ts";

describe("Werewolf v1 ruleset", () => {
  it("pins the switches: one doctor who may self-protect but never repeat, a vote for nobody, an optional jester, no priority modifiers", () => {
    expect(RULE_SWITCHES.doctor).toBe("one");
    expect(RULE_SWITCHES.doctorSelfProtect).toBe(true);
    expect(RULE_SWITCHES.doctorRepeatProtect).toBe("not-consecutive");
    expect(RULE_SWITCHES.noExileVoteOption).toBe(true);
    expect(RULE_SWITCHES.jester).toBe("optional");
    expect(RULE_SWITCHES.priorityModifiers).toEqual([]);
    expect(RULE_SWITCHES).toMatchObject({
      wolfWinCondition: "parity",
      firstPhase: "night",
      revealRoleOnDeath: false,
      exileThreshold: "plurality",
      tieRule: "no-exile",
      seerLearns: "wolf-or-not",
      lastWords: "exiled-only",
      speakingOrder: "bid",
    });
  });

  it("has unique rule IDs", () => {
    const ids = RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("generates the rules text agents read from the ruleset, with every rule, cap and bid level", () => {
    const text = rulesText(parseConfig({ caps: { discussionRounds: 4, wolfMessagesPerWolf: 1 } }));
    for (const rule of RULES) expect(text).toContain(`[${rule.id}] ${"player" in rule ? rule.player : rule.text}`);
    expect(text).not.toMatch(/\bseats?\b/i);
    expect(text).toContain("8 players. 2 wolves; 6 on the village team (1 seer, 1 doctor and 4 villagers).");
    const noDoctor = rulesText(parseConfig({ roleMix: { wolf: 2, seer: 1, villager: 5 } }));
    expect(noDoctor).toContain("8 players. 2 wolves; 6 on the village team (1 seer and 5 villagers).");
    expect(text).toContain("4 bidding rounds per day discussion; 1 messages per wolf");
    BID_LEVELS.forEach((meaning, level) => expect(text).toContain(`${level}: ${meaning}`));
    expect(BID_LEVELS).toHaveLength(8);
  });

  it("[WW1-SETUP-2] tells players when some roles were fixed before the deal, without saying which", () => {
    expect(rulesText(parseConfig({}))).toContain("[WW1-SETUP-2] Roles are dealt at random.");
    const pinned = rulesText(parseConfig({ roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 }, seatPins: { "haiku-3": "jester" } }));
    expect(pinned).toContain("some players' roles were fixed before the deal");
    expect(pinned).not.toContain("haiku-3");
  });

  it("[WW1-JESTER-1] tells players in plain words that an exiled jester wins alone and everyone else loses", () => {
    const text = rulesText(parseConfig({}));
    expect(text).toContain("[WW1-JESTER-1] If the match has a jester, the jester's goal is to be exiled by the vote.");
    expect(text).toContain("the jester wins alone, and every other player, wolves and village alike, loses.");
  });

  it("declares its floor rules: bids for the day, turns for the wolf meeting, neither switchable (ADR 12)", () => {
    expect(werewolf.floorRules).toEqual({
      "day-discussion": { allowed: ["bid"], default: "bid", switchable: false },
      "wolf-meeting": { allowed: ["round-robin"], default: "round-robin", switchable: false },
    });
    expect(werewolf.kind).toBe("game");
  });
});
