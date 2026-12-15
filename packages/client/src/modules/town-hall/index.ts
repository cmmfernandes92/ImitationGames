import { BoxedSubtitle } from "../../overlay/kit/boxed-subtitle.ts";
import { createTownHallStage } from "../../stages/town-hall/town-hall-stage.ts";
import type { ModulePresentation } from "../presentation.ts";
import { presentTownHall } from "./presenter.ts";
import { applyToHall, initialHall, type HallScreen } from "./state.ts";

/**
 * The town hall's presentation (ADR 24, ADR 28): its events as beats, played in the social episodes' space on that
 * space's own stage (ADR 29), so it looks exactly as approved.
 */
export const townHallPresentation: ModulePresentation<HallScreen> = {
  moduleId: "town-hall",
  initialState: initialHall,
  apply: applyToHall,
  present: presentTownHall,
  subtitle: BoxedSubtitle,
  seats: (state) => state.seats,
  pacing: { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
  hostCloseConfirm: "End the town hall for everyone?",
  places: {},
  stage: createTownHallStage,
};
