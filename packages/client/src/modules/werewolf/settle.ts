import type { SeatId } from "@ig/core/domain";
import type { RoleId } from "@ig/werewolf/contract";
import type { Effect } from "../../director/beat.ts";
import { PLACES } from "./presenter.ts";
import { withRole, type WerewolfScreen } from "./state.ts";
import { ROLE_TITLES } from "./titles.ts";

/** Nameplate title effects for each seat in `seats` whose role this viewer has been shown. */
function titled(seats: readonly SeatId[], roles: Readonly<Record<SeatId, RoleId>>): Effect[] {
  return seats.flatMap((seat) => {
    const role = roles[seat];
    return role ? [{ type: "title" as const, seat, title: ROLE_TITLES[role] }] : [];
  });
}

/**
 * Werewolf's `settle`: a place's whole state as effects that put it there at once, arranged out of sight before the
 * place is shown and set on a seek or skip (ADR 34). It must match playing: skipping to any event leaves a place as
 * playing up to that event would. Pure.
 */
export function settleWerewolf(state: WerewolfScreen, place: string): readonly Effect[] {
  switch (place) {
    case PLACES.village: {
      const all = state.seats.map((s) => s.seatId);
      const present = all.filter((s) => !state.out.includes(s) || s === state.leaving);
      const light = state.phase === "setup" || state.phase === "night" ? "night" : "day";
      return [
        { type: "present", seats: present },
        ...titled(all, state.roles),
        { type: "light", name: light },
        { type: "speak", seat: state.speaker },
      ];
    }
    case PLACES.meeting: {
      const wolves = withRole(state, "wolf").filter((s) => !state.out.includes(s));
      const speaker = state.speaker !== null && wolves.includes(state.speaker) ? state.speaker : null;
      return [
        { type: "present", seats: wolves },
        ...titled(wolves, state.roles),
        { type: "speak", seat: speaker },
      ];
    }
    case PLACES.seer:
    case PLACES.doctor:
    case PLACES.jester: {
      const role: RoleId = place;
      const seat = withRole(state, role)[0];
      const seats = seat ? [seat] : [];
      return [
        { type: "present", seats },
        ...titled(seats, state.roles),
        { type: "wake", on: role === "seer" && state.checking },
      ];
    }
    default:
      return [];
  }
}
