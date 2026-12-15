import type { Phase, PhaseContext } from "@ig/core/domain";
import type { HungerGamesConfig } from "../domain/config.ts";
import type { HungerGamesEvent } from "../domain/events.ts";
import type { HungerGamesState } from "../domain/state.ts";

export type HungerGamesContext = PhaseContext<HungerGamesState, HungerGamesEvent, HungerGamesConfig>;
export type HungerGamesPhase = Phase<HungerGamesState, HungerGamesEvent, HungerGamesConfig>;
