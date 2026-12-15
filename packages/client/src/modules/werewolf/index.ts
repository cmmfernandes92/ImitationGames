import type { ModulePresentation } from "../presentation.ts";
import { BoxedSubtitle } from "../../overlay/kit/boxed-subtitle.ts";
import { createCourt } from "../../stage/kit/court/court.ts";
import { createHouse } from "../../stage/kit/room/house.ts";
import { soloPlace } from "../../stage/places/solo.ts";
import { DOCTOR_HOUSE, DOCTOR_HOUSE_PROPS } from "./places/doctor-house.ts";
import { JESTER_STAGE, JESTER_STAGE_PROPS } from "./places/jester-stage.ts";
import { meetingPlace } from "./places/meeting-place.ts";
import { openingPlace } from "./places/opening-place.ts";
import { SEER_HOUSE } from "./places/seer-house.ts";
import { villagePlace } from "./places/village-place.ts";
import { AMBIENCE } from "./ambience.ts";
import { WEREWOLF_CAMERA } from "./camera.ts";
import { INSTRUMENTS } from "./props/instruments.ts";
import { PLACES, presentWerewolf } from "./presenter.ts";
import { settleWerewolf } from "./settle.ts";
import { applyToScreen, initialScreen, type WerewolfScreen } from "./state.ts";
import { ALL_TITLES } from "./titles.ts";

/** The place shown before the match is started on screen. */
const OPENING = "opening";

/** Says what a layout gets wrong (it is built all the same), and passes the place on. */
function warned<T extends { readonly name: string; readonly warnings: readonly string[] }>(place: T): T {
  for (const warning of place.warnings) console.warn(`[${place.name}] ${warning}`);
  return place;
}

/**
 * Werewolf's presentation (ADR 24): how its events become beats, and the places they play in.
 */
export const werewolfPresentation: ModulePresentation<WerewolfScreen> = {
  moduleId: "werewolf",
  initialState: initialScreen,
  apply: applyToScreen,
  present: presentWerewolf,
  settle: settleWerewolf,
  subtitle: BoxedSubtitle,
  seats: (state) => state.seats,
  pacing: { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
  opening: OPENING,
  titles: ALL_TITLES,
  places: {
    [OPENING]: openingPlace,
    [PLACES.jester]: soloPlace((ctx, look) => warned(createCourt(ctx, JESTER_STAGE, { look, props: JESTER_STAGE_PROPS })), { camera: WEREWOLF_CAMERA }),
    [PLACES.meeting]: meetingPlace,
    [PLACES.seer]: soloPlace((ctx, look) => warned(createHouse(ctx, SEER_HOUSE, { look, instruments: INSTRUMENTS })), { ambience: AMBIENCE.seer, camera: WEREWOLF_CAMERA }),
    [PLACES.doctor]: soloPlace((ctx, look) => warned(createHouse(ctx, DOCTOR_HOUSE, { look, props: DOCTOR_HOUSE_PROPS, instruments: INSTRUMENTS })), { camera: WEREWOLF_CAMERA }),
    [PLACES.village]: villagePlace,
  },
};
