// The outside games the harness knows, by id (`--game`).

import type { GameDefinition } from "../game.ts";
import { DISCO_ELYSIUM } from "./disco-elysium.ts";

const GAMES: Readonly<Record<string, GameDefinition>> = { [DISCO_ELYSIUM.id]: DISCO_ELYSIUM };

export function gameFor(id: string): GameDefinition {
  const game = GAMES[id];
  if (!game) throw new Error(`unknown game ${id}: use ${Object.keys(GAMES).join(" or ")}`);
  return game;
}
