import type { ModuleDefinition } from "@ig/core/domain";
import { parseConfig, type WerewolfConfig } from "./domain/config.ts";
import type { WerewolfEvent } from "./domain/events.ts";
import { checkEnd, closing, isActive, nextPhase, setup, type WerewolfOutcome } from "./domain/rules.ts";
import { RULESET_VERSION } from "./domain/ruleset.ts";
import { apply, initialState, type WerewolfState } from "./domain/state.ts";
import { dawn } from "./phases/dawn.ts";
import { dayDiscussion } from "./phases/day-discussion.ts";
import { lastWords } from "./phases/last-words.ts";
import { night } from "./phases/night.ts";
import { vote } from "./phases/vote.ts";
import { rulesText } from "./rules-text.ts";

export type WerewolfModule = ModuleDefinition<WerewolfState, WerewolfEvent, WerewolfConfig, WerewolfOutcome>;

export const werewolf: WerewolfModule = {
  id: "werewolf",
  kind: "game",
  rulesetVersion: RULESET_VERSION,
  parseConfig,
  setup,
  initialState,
  apply,
  nextPhase,
  phases: {
    night,
    dawn,
    "day-discussion": dayDiscussion,
    vote,
    "last-words": lastWords,
  },
  isActive,
  checkEnd,
  closing,
  floorRules: {
    "day-discussion": { allowed: ["bid"], default: "bid", switchable: false },
    "wolf-meeting": { allowed: ["round-robin"], default: "round-robin", switchable: false },
  },
  rulesText,
};
