import type { EventEnvelope } from "@ig/core/domain";
import type { Beat } from "../../director/beat.ts";
import type { HallScreen, Shown } from "./state.ts";

/** The town hall's one place: the space every social episode plays in (ADR 28, ADR 29). */
export const HALL = "hall";

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const nameIn = (state: HallScreen, seat: string) => state.seats.find((s) => s.seatId === seat)?.displayName ?? seat;

/**
 * A town hall's events as beats (ADR 24): the host's lines and the contestants' speech as subtitles, the floor as
 * where the orbs look. Pure: no clock, no renderer. The switch covers every event the feed can carry.
 */
export function presentTownHall(envelope: EventEnvelope, state: HallScreen): readonly Beat[] {
  const event = envelope.event as Shown;
  switch (event.type) {
    case "town_hall_opened":
      return [{ place: HALL, shot: { name: "hold" }, effects: [{ type: "present", seats: event.order }, { type: "speak", seat: null }], seconds: 1 }];
    case "host_spoke":
      // Everyone turns back to the host (the camera); the space answers the voice.
      return [{ effects: [{ type: "speak", seat: null }, { type: "host", words: words(event.text) }], line: { kind: "host", speaker: state.hostName, text: event.text } }];
    case "cue":
      return [{ line: { kind: "narration", text: event.text } }];
    case "floor_granted":
      return [{ effects: [{ type: "speak", seat: event.seat }], seconds: 0.4 }];
    case "utterance":
      if (event.failed) return [{ line: { kind: "narration", text: `${nameIn(state, event.seat)}'s answer didn't come through.` }, seconds: 2 }];
      if (event.silent) return [{ line: { kind: "narration", text: `${nameIn(state, event.seat)} says nothing.` }, seconds: 2 }];
      return [{ line: { kind: "said", seat: event.seat, text: event.text, ...(event.cut ? { note: "cut off" } : {}) } }];
    case "floor_policy_changed":
      return [{ effects: [{ type: "speak", seat: null }], line: { kind: "narration", text: `${state.hostName} gives the floor from now on.` }, seconds: 2 }];
    case "town_hall_closed":
      return [{ effects: [{ type: "speak", seat: null }], line: { kind: "card", text: state.kind === "aftermath" ? "The aftermath ends." : "The gathering ends." }, seconds: 4 }];
    case "episode_started":
    case "phase_started":
    case "linked_record":
    case "reasoning":
    case "direction_given":
    case "aside":
    case "bid_placed":
    case "episode_ended":
      return [];
    default: {
      const unhandled: never = event;
      throw new Error(`no beats for ${(unhandled as { type: string }).type}`);
    }
  }
}
