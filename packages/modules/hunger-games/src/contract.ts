/**
 * The Hunger Games' contract with its presentation (ADR 24): the types the client may see, and nothing
 * else. Types only: the client never runs the module's code.
 */
export type { HungerGamesConfig, PodKind, SectorId, Terrain } from "./domain/config.ts";
export type { HungerGamesEvent, HungerGamesEventType } from "./domain/events.ts";
export type { RequestKind } from "./domain/requests.ts";
export type { HungerGamesOutcome } from "./domain/rules.ts";
export type { PhaseId } from "./domain/state.ts";
export type { DeathCause, Item, Weapon } from "./domain/types.ts";
