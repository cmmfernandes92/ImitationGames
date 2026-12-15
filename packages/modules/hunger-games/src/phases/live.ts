import type { SeatId } from "@ig/core/domain";
import { boardFor, type Board } from "../domain/board.ts";
import { tribute, type HungerGamesState, type TributeState } from "../domain/state.ts";
import type { HungerGamesContext } from "./types.ts";

/** What a phase reads as it goes: the board, and the state as it is now. Every emit changes the state, so it is read afresh each time. */
export interface Live {
  readonly board: Board;
  state(): HungerGamesState;
  /** A tribute as it is now. */
  t(id: SeatId): TributeState;
}

export function live(ctx: HungerGamesContext): Live {
  return {
    board: boardFor(ctx.config),
    state: () => ctx.state(),
    t: (id) => tribute(ctx.state(), id),
  };
}
