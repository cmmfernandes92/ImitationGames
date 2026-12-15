/**
 * The town hall's contract with its presentation (ADR 24): the types the client may see, and nothing else.
 * Types only: the client never runs the module's code.
 */
export type { FloorMode, TownHallKind } from "./domain/config.ts";
export type { TownHallEvent } from "./domain/events.ts";
