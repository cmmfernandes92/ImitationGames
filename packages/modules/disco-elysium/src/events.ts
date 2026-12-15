import type { EpisodeId } from "@ig/core/domain";
import type { Move } from "./moves.ts";

export const DISCO_ELYSIUM_MODULE_ID = "disco-elysium";
export const DISCO_ELYSIUM_RULESET_VERSION = "disco-elysium-v1";

/** Turns per round: keeps each round comfortably under the archive's 30,000-character read cap. */
export const ROUND_TURNS = 40;

/** The round a turn belongs to (1-based; turn 0 is setup). */
export function roundOf(turn: number): number {
  return turn <= 0 ? 0 : Math.ceil(turn / ROUND_TURNS);
}

/**
 * Events of a Disco Elysium stream played through the screen harness (ADR 30).
 * Thinking never becomes an event (ADR 23).
 */
export type DiscoElysiumEvent =
  | {
      readonly type: "run_started";
      readonly game: string;
      readonly firstTurn: number;
      /** The previous stream's episode id when carrying on from it (never `linkedTo`, which means an aftermath). */
      readonly continues?: EpisodeId;
      /** True when the episode was imported from a played run's files rather than written live. */
      readonly imported?: true;
    }
  | {
      readonly type: "screen_shown";
      readonly turn: number;
      readonly file: string;
      readonly width: number;
      readonly height: number;
    }
  | { readonly type: "note_written"; readonly turn: number; readonly text: string }
  | {
      readonly type: "line_spoken";
      readonly turn: number;
      readonly text: string;
      readonly clip?: string;
      readonly seconds?: number;
    }
  | { readonly type: "move_made"; readonly turn: number; readonly move: Move }
  | { readonly type: "move_dropped"; readonly turn: number; readonly why: string }
  | { readonly type: "host_message"; readonly text: string }
  | {
      readonly type: "log_folded";
      readonly turn: number;
      readonly summary: string;
      readonly before: number;
      readonly after: number;
    }
  | {
      readonly type: "game_saved";
      readonly turn: number;
      /** Saved file name when the quick save succeeded. */
      readonly file?: string;
      /** Why the quick save failed, when it did. */
      readonly error?: string;
      /** The log's own note for a failed save, shown as is in the contestant's record. */
      readonly note?: string;
    }
  | { readonly type: "paused"; readonly turn: number; readonly reason: string }
  | { readonly type: "resumed"; readonly turn: number };
