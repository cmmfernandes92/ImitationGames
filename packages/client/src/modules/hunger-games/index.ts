import type { EventEnvelope } from "@ig/core/domain";
import type { ModulePresentation } from "../presentation.ts";
import type { HungerGamesEffect, HungerGamesShot } from "./beats.ts";
import { HungerGamesOverlay, HungerGamesSubtitle } from "./overlay/index.ts";
import { arenaPlace } from "./places/arena/place.ts";
import { roomPlace } from "./places/room/place.ts";
import { airedAsides, presentHungerGames } from "./presenter.ts";
import { settleHungerGames } from "./settle.ts";
import { applyToScreen, dropAsides, initialScreen, type HungerGamesScreen } from "./state.ts";

/** Removes any asides the presenter aired before this event, then folds the event into the screen state. */
function apply(state: HungerGamesScreen, envelope: EventEnvelope): HungerGamesScreen {
  return applyToScreen(dropAsides(state, airedAsides(envelope, state)), envelope);
}

/**
 * The Hunger Games' presentation (ADR 24): how its events fold and become beats, how places settle from state,
 * its standing overlay, and its two places (`arena` and `room`).
 */
export const hungerGamesPresentation: ModulePresentation<HungerGamesScreen, HungerGamesEffect, HungerGamesShot> = {
  moduleId: "hunger-games",
  initialState: initialScreen,
  apply,
  present: presentHungerGames,
  settle: settleHungerGames,
  overlay: HungerGamesOverlay,
  subtitle: HungerGamesSubtitle,
  seats: (state) => state.seats,
  pacing: { focusHold: 2.4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
  places: {
    arena: arenaPlace,
    room: roomPlace,
  },
};
