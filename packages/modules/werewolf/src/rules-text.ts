import type { WerewolfConfig } from "./domain/config.ts";
import { BID_LEVELS, RULES, RULESET_VERSION, type Rule } from "./domain/ruleset.ts";

/** The rules as agents read them, generated from the ruleset so the two can't drift. Players read each rule's player wording. */
export function rulesText(config: WerewolfConfig): string {
  const { roleMix, caps } = config;
  const players = roleMix.wolf + roleMix.seer + roleMix.doctor + roleMix.jester + roleMix.villager;
  const village = roleMix.seer + roleMix.doctor + roleMix.villager;
  const villageRoles = listing([
    ...(roleMix.seer ? [count(roleMix.seer, "seer")] : []),
    ...(roleMix.doctor ? [count(roleMix.doctor, "doctor")] : []),
    count(roleMix.villager, "villager"),
  ]);
  return [
    `Werewolf (${RULESET_VERSION}).`,
    `This match: ${players} players. ${count(roleMix.wolf, "wolf", "wolves")}; ${roleMix.jester ? `${count(roleMix.jester, "jester")}; ` : ""}${village} on the village team (${villageRoles}).`,
    `Caps: ${caps.discussionRounds} bidding rounds per day discussion; ${caps.wolfMessagesPerWolf} messages per wolf in a wolf meeting.`,
    "",
    ...RULES.map((r: Rule) => `[${r.id}] ${playerWording(r, config)}`),
    "",
    "Bid scale:",
    ...BID_LEVELS.map((meaning, level) => `${level}: ${meaning}`),
  ].join("\n");
}

/** "a, b and c". */
function listing(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "1 wolf", "2 wolves". */
function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A rule as players read it in this match. Pinned roles make "dealt at random" untrue, so it says so (principle 7). */
function playerWording(rule: Rule, config: WerewolfConfig): string {
  const wording = rule.player ?? rule.text;
  const pinned = Object.keys(config.pins).length + Object.keys(config.seatPins).length > 0;
  return rule.id === "WW1-SETUP-2" && pinned ? "Roles are dealt at random, except that some players' roles were fixed before the deal. Who and which aren't told." : wording;
}

