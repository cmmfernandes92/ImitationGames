import { describe, expect, it } from "vitest";
import { BID_LEVELS, parseConfig, RULE_SWITCHES, RULES, rulesText, werewolf } from "../src/index.ts";

describe("Werewolf v1 ruleset", () => {
  it("pins the switches decided for v1: no doctor, no 'no exile' option, no priority modifiers", () => {
    expect(RULE_SWITCHES.doctor).toBe("none");
    expect(RULE_SWITCHES.noExileVoteOption).toBe(false);
    expect(RULE_SWITCHES.priorityModifiers).toEqual([]);
    expect(RULE_SWITCHES).toMatchObject({
      wolfWinCondition: "parity",
      firstPhase: "night",
      revealRoleOnDeath: false,
      exileThreshold: "plurality",
      tieRule: "no-exile",
      seerLearns: "team",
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
    for (const rule of RULES) expect(text).toContain(`[${rule.id}] ${rule.text}`);
    expect(text).toContain("4 bidding rounds per day discussion; 1 messages per wolf");
    BID_LEVELS.forEach((meaning, level) => expect(text).toContain(`${level}: ${meaning}`));
    expect(BID_LEVELS).toHaveLength(8);
  });

  it("declares its floor rules: bids for the day, turns for the wolf meeting, neither switchable (ADR 12)", () => {
    expect(werewolf.floorRules).toEqual({
      "day-discussion": { allowed: ["bid"], default: "bid", switchable: false },
      "wolf-meeting": { allowed: ["round-robin"], default: "round-robin", switchable: false },
    });
    expect(werewolf.kind).toBe("game");
  });
});
