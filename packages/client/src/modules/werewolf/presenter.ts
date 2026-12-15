import type { EventEnvelope, RequestId, SeatId } from "@ig/core/domain";
import type { RoleId, WerewolfOutcome } from "@ig/werewolf/contract";
import type { Beat, Effect } from "../../director/beat.ts";
import { LINES, nobody } from "./lines.ts";
import { beforeLastWords, inPlay, nameOf, withRole, type Shown, type WerewolfScreen } from "./state.ts";
import { ROLE_TITLES } from "./titles.ts";

/** Werewolf's places, by the ids its beats name. */
export const PLACES = {
  /** The jester's stage: its first-night plan. */
  jester: "jester",
  /** Where the wolves meet at night. */
  meeting: "meeting",
  /** The seer's house and the doctor's: their night moments. */
  seer: "seer",
  doctor: "doctor",
  /** Dawn, the day's talk, the vote, exile and the ending. */
  village: "village",
} as const;

/** Seconds a night visit opens with at the least, whatever is said: the camera is coming in slowly on the seer or doctor. */
const ARRIVE_SECONDS = 6;
/** Seconds a night action holds at the least: the slow move to the instrument has to land. */
const AT_WORK_SECONDS = 5.5;
/** Seconds the wolves' choice holds: the camera is pulling slowly back from the circle. */
const CHOSEN_SECONDS = 4.5;
/** Seconds the camera takes closing in on the seat the wolves killed, before it is shown to be dead. */
const CLOSING_IN_SECONDS = 6.5;
/** Seconds the village is looked at, whole, before the votes are read out. */
const BEFORE_VOTE_SECONDS = 2.5;

/**
 * Werewolf's presenter (glossary; ADR 24): one event as beats, given everything presented before it.
 * Pure, so it is tested without a renderer. The switch is exhaustive: a new event type won't compile
 * until someone decides how it is shown.
 *
 * Three things are ordered for the screen, none of them changing what is shown:
 *   - an aside arrives before its action. A wolf's is shown after its pick; a seer's or a doctor's is
 *     shown first, as the camera comes in on them, and only then do they turn to their work;
 *   - an exiled seat's death arrives before its last words, and it leaves the screen after them;
 *   - bids are never shown, and neither is who was given the floor until they speak.
 *
 * A night kill is shown in two steps: the camera closes in on the victim's orb, then the orb is destroyed.
 *
 * A phase has no title card: night and day are shown by the village's light turning, which takes as
 * long as the village says it does.
 *
 * A seat's nameplate says its role wherever this viewer has been shown it, and only there: the spectator
 * sees every role from the first night, a seat only its own until the roles are revealed. A place is told
 * its seats' titles in the beats that bring those seats into it.
 */
export function presentWerewolf(envelope: EventEnvelope, state: WerewolfScreen): readonly Beat[] {
  const event = envelope.event as Shown;
  const n = (seat: SeatId) => nameOf(state, seat);
  /** The nameplates of these seats, as far as this viewer has been shown their roles. */
  const titled = (seats: readonly SeatId[], roles: Readonly<Record<SeatId, RoleId>> = state.roles): Effect[] =>
    seats.flatMap((seat) => {
      const role = roles[seat];
      return role ? [{ type: "title" as const, seat, title: ROLE_TITLES[role] }] : [];
    });
  /** The wolves still in play, in their circle, each with its nameplate. */
  const pack = (): Effect[] => {
    const wolves = withRole(state, "wolf").filter((s) => !state.out.includes(s));
    return [{ type: "present", seats: wolves }, ...titled(wolves)];
  };
  /** The aside that came with this action, as the beat that follows it. */
  const aside = (requestId: RequestId, place: string): Beat[] => {
    const said = state.asides[requestId];
    return said && said.text.trim() ? [{ place, shot: { seat: said.seat }, effects: [{ type: "look", seat: said.seat, at: "camera" }], line: { kind: "aside", seat: said.seat, text: said.text, note: "to the audience" } }] : [];
  };
  /**
   * A night visit opens on the resident: the camera comes in slowly while it tells the audience what it
   * is about to do (its aside), or for a moment if it has nothing to say.
   */
  const visit = (place: string, seat: SeatId, requestId: RequestId): Beat[] => {
    const said = state.asides[requestId];
    const here: Effect[] = [{ type: "present", seats: [seat] }, ...titled([seat])];
    return said && said.text.trim()
      ? [{ place, shot: { seat }, effects: [...here, { type: "look", seat, at: "camera" }], line: { kind: "aside", seat, text: said.text, note: "to the audience" }, seconds: ARRIVE_SECONDS }]
      : [{ place, shot: { seat }, effects: here, seconds: ARRIVE_SECONDS }];
  };
  /** An exiled seat that had no last words leaves before anything else happens. */
  const leave: Beat[] = state.leaving !== null && !beforeLastWords(event) ? [{ place: PLACES.village, shot: { seat: state.leaving }, effects: [{ type: "out", seat: state.leaving }] }] : [];

  switch (event.type) {
    case "episode_started":
    case "role_assigned":
    case "wolf_pack":
    case "reasoning":
    case "direction_given":
    case "aside":
    case "bid_placed":
    case "floor_granted":
    case "floor_policy_changed":
    case "speech_form":
      return leave;

    case "phase_started":
      if (event.phase === "night") {
        // the first night opens on the jester or the wolves themselves; later nights fall over the village
        return event.round === 1
          ? leave
          : [...leave, { place: PLACES.village, shot: { name: "home" }, effects: [{ type: "speak", seat: null }, { type: "light", name: "night" }] }];
      }
      if (event.phase === "dawn") {
        return [...leave, { place: PLACES.village, shot: { name: "home" }, effects: [{ type: "present", seats: inPlay(state) }, ...titled(state.seats.map((s) => s.seatId)), { type: "light", name: "day" }] }];
      }
      if (event.phase === "vote") return [...leave, { place: PLACES.village, shot: { name: "home" }, effects: [{ type: "speak", seat: null }], seconds: BEFORE_VOTE_SECONDS }];
      return leave;

    case "jester_plan":
      return [{ place: PLACES.jester, shot: { seat: event.seat }, effects: [{ type: "present", seats: [event.seat] }, ...titled([event.seat]), { type: "look", seat: event.seat, at: "camera" }, { type: "speak", seat: event.seat }], line: { kind: "aside", seat: event.seat, text: event.text, note: "to the audience" } }];

    case "wolf_message":
      return [{ place: PLACES.meeting, shot: { seat: event.seat }, effects: [...pack(), { type: "speak", seat: event.seat }], line: { kind: "said", seat: event.seat, text: event.text, note: "to the wolves" } }];
    case "wolf_pick":
      return [
        { place: PLACES.meeting, shot: { seat: event.seat }, effects: [...pack(), { type: "speak", seat: event.seat }], line: { kind: "narration", text: LINES.picks(n(event.seat), n(event.target)) } },
        ...aside(event.requestId, PLACES.meeting),
      ];
    case "wolf_choice":
      return [{ place: PLACES.meeting, shot: { name: "home" }, effects: [{ type: "speak", seat: null }], line: { kind: "narration", text: LINES.chosen(n(event.target), event.tieBreak) }, seconds: CHOSEN_SECONDS }];

    case "seer_check":
      return [
        ...visit(PLACES.seer, event.seer, event.requestId),
        { place: PLACES.seer, shot: { name: "instrument" }, effects: [{ type: "wake", on: true }], line: { kind: "narration", text: LINES.checks(n(event.seer), n(event.target)) }, seconds: AT_WORK_SECONDS },
      ];
    case "seer_result":
      return [
        { place: PLACES.seer, shot: { name: "instrument" }, line: { kind: "narration", text: LINES.verdict(n(event.target), event.isWolf) } },
        { place: PLACES.seer, effects: [{ type: "wake", on: false }], seconds: 1.2 },
      ];
    case "doctor_protect":
      return [
        ...visit(PLACES.doctor, event.doctor, event.requestId),
        { place: PLACES.doctor, shot: { name: "instrument" }, effects: [{ type: "wake", on: true }], line: { kind: "narration", text: LINES.protects(n(event.doctor), n(event.target), event.doctor === event.target) }, seconds: AT_WORK_SECONDS },
        { place: PLACES.doctor, effects: [{ type: "wake", on: false }], seconds: 1.2 },
      ];

    case "kill_prevented":
      return [{ place: PLACES.village, shot: { seat: event.target }, line: { kind: "narration", text: LINES.saved(n(event.target)) } }];
    case "no_night_death":
      return [{ place: PLACES.village, shot: { name: "home" }, line: { kind: "narration", text: LINES.quietNight() } }];
    case "death":
      return event.cause === "night"
        ? [
            // the camera turns to one orb as it would to any seat, then pushes slowly in on it and says nothing; only then does the cross come down
            { place: PLACES.village, shot: { seat: event.seat }, effects: [{ type: "speak", seat: null }] },
            { place: PLACES.village, shot: { seat: event.seat, near: true }, seconds: CLOSING_IN_SECONDS },
            { place: PLACES.village, effects: [{ type: "out", seat: event.seat }], line: { kind: "narration", text: LINES.killed(n(event.seat), event.team) } },
          ]
        : [{ place: PLACES.village, shot: { seat: event.seat }, effects: [{ type: "speak", seat: null }], line: { kind: "narration", text: LINES.exiled(n(event.seat), event.team) } }];

    case "confessional":
      // The seat's private word to the audience, right before its speech (ADR 23): the camera pushes
      // slowly in on its orb, the edges darken and the rest of the village melts away. The speech that
      // follows has no focus, so the picture comes back to normal for it.
      return [...leave, { place: PLACES.village, shot: { seat: event.seat, near: true }, focus: true, effects: [{ type: "look", seat: event.seat, at: "camera" }], line: { kind: "aside", seat: event.seat, text: event.text, note: "confessional" } }];
    case "utterance":
      return [...leave, { place: PLACES.village, shot: { seat: event.seat }, effects: [{ type: "speak", seat: event.seat }], line: { kind: "said", seat: event.seat, text: event.text } }];
    case "vote_revealed": {
      const target = nobody(event.target) ? null : event.target;
      return [
        {
          place: PLACES.village,
          shot: { seat: event.voter },
          effects: [{ type: "speak", seat: event.voter }, ...(target ? [{ type: "look" as const, seat: event.voter, at: target }] : [])],
          line: { kind: "said", seat: event.voter, text: event.text, note: LINES.votesFor(target ? n(target) : null) },
        },
      ];
    }
    case "vote_result": {
      const counts = LINES.tally(event.counts.map((c) => ({ target: nobody(c.target) ? "nobody" : n(c.target), votes: c.votes })));
      const verdict = event.exiled ? LINES.mostVotes(n(event.exiled)) : LINES.noExile(event.tied.map((t) => (nobody(t) ? "nobody" : n(t))));
      return [{ place: PLACES.village, shot: { name: "home" }, effects: [{ type: "speak", seat: null }], line: { kind: "narration", text: `${counts}. ${verdict}` } }];
    }
    case "last_words":
      return [
        { place: PLACES.village, shot: { seat: event.seat }, effects: [{ type: "speak", seat: event.seat }], line: { kind: "said", seat: event.seat, text: event.text, note: "last words" } },
        { place: PLACES.village, shot: { seat: event.seat }, effects: [{ type: "speak", seat: null }, { type: "out", seat: event.seat }] },
      ];

    case "roles_revealed": {
      const byRole: Record<RoleId, string[]> = { wolf: [], seer: [], doctor: [], jester: [], villager: [] };
      for (const seat of state.seats) {
        const role = event.roles[seat.seatId];
        if (role) byRole[role].push(seat.displayName);
      }
      // every nameplate takes its role now, whoever is watching
      return [...leave, { place: PLACES.village, shot: { name: "home" }, effects: [{ type: "speak", seat: null }, ...titled(state.seats.map((s) => s.seatId), event.roles)], line: { kind: "narration", text: LINES.roles(byRole) } }];
    }
    case "episode_ended": {
      if (event.ending.kind !== "outcome") return [...leave, { line: { kind: "card", text: LINES.ended(event.ending.kind) } }];
      const outcome = event.ending.outcome as WerewolfOutcome;
      return [...leave, { place: PLACES.village, shot: { name: "home" }, line: { kind: "card", text: LINES.wins(outcome.winningTeam), note: outcome.winningSeats.map(n).join(" · ") }, seconds: 8 }];
    }
    default: {
      const unhandled: never = event;
      throw new Error(`no beats for ${(unhandled as { type: string }).type}`);
    }
  }
}
