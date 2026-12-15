import type { ModuleDefinition } from "@ig/core/domain";
import { parseConfig, type HungerGamesConfig } from "./domain/config.ts";
import type { HungerGamesEvent } from "./domain/events.ts";
import { checkEnd, closing, isActive, nextPhase, setup, type HungerGamesOutcome } from "./domain/rules.ts";
import { RULESET_VERSION } from "./domain/ruleset.ts";
import { apply, initialState, type HungerGamesState } from "./domain/state.ts";
import { morning } from "./phases/morning.ts";
import { night } from "./phases/night.ts";
import { orders } from "./phases/orders.ts";
import { resolution } from "./phases/resolution.ts";
import { talk } from "./phases/talk.ts";
import { rulesText } from "./rules-text.ts";

export type HungerGamesModule = ModuleDefinition<HungerGamesState, HungerGamesEvent, HungerGamesConfig, HungerGamesOutcome>;

export const hungerGames: HungerGamesModule = {
  id: "hunger-games",
  kind: "game",
  rulesetVersion: RULESET_VERSION,
  parseConfig,
  setup,
  initialState,
  apply,
  nextPhase,
  phases: { morning, talk, orders, resolution, night },
  isActive,
  checkEnd,
  closing,
  floorRules: {
    talk: { allowed: ["round-robin"], default: "round-robin", switchable: false },
  },
  rulesText,
};
