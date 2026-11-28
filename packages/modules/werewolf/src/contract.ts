/**
 * Werewolf's contract with its presentation (ADR 24): the types the client may see, and nothing
 * else. Types only: the client never runs the module's code.
 */
export type { SpeechIntent, VoteTarget, WerewolfEvent } from "./domain/events.ts";
export type { RequestKind } from "./domain/requests.ts";
export type { RoleId, Team } from "./domain/roles.ts";
export type { WerewolfOutcome } from "./domain/rules.ts";
export type { PhaseId } from "./domain/state.ts";
