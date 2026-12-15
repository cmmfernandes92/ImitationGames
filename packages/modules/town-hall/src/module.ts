import type { ModuleDefinition } from "@ig/core/domain";
import { parseConfig, type TownHallConfig } from "./domain/config.ts";
import { CONVERSATION, type TownHallEvent } from "./domain/events.ts";
import { checkEnd, closing, isActive, nextPhase, setup } from "./domain/rules.ts";
import { RULESET_VERSION } from "./domain/ruleset.ts";
import { apply, initialState, type TownHallState } from "./domain/state.ts";
import { hall } from "./phases/hall.ts";
import { rulesText } from "./prompt/rules-text.ts";

export type TownHallModule = ModuleDefinition<TownHallState, TownHallEvent, TownHallConfig, never>;

/** The town hall: the one social module (ADR 28). Gatherings and aftermaths; no winners. */
export const townHall: TownHallModule = {
  id: "town-hall",
  kind: "social",
  rulesetVersion: RULESET_VERSION,
  parseConfig,
  setup: (config, seats) => setup(config, seats),
  initialState,
  apply,
  nextPhase,
  phases: { hall },
  isActive,
  checkEnd,
  closing,
  floorRules: {
    [CONVERSATION]: { allowed: ["moderated", "round-robin"], default: "moderated", switchable: true },
  },
  rulesText,
};
