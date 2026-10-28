import type { WerewolfConfig } from "./domain/config.ts";
import { BID_LEVELS, RULES, RULESET_VERSION } from "./domain/ruleset.ts";

/** The rules as agents read them, generated from the ruleset so the two can't drift. */
export function rulesText(config: WerewolfConfig): string {
  const { roleMix, caps } = config;
  return [
    `Werewolf (${RULESET_VERSION}).`,
    `This match: ${roleMix.wolf} wolves, ${roleMix.seer} seer, ${roleMix.villager} villagers.`,
    `Caps: ${caps.discussionRounds} bidding rounds per day discussion; ${caps.wolfMessagesPerWolf} messages per wolf in a wolf meeting.`,
    "",
    ...RULES.map((r) => `[${r.id}] ${r.text}`),
    "",
    "Bid scale:",
    ...BID_LEVELS.map((meaning, level) => `${level}: ${meaning}`),
  ].join("\n");
}
