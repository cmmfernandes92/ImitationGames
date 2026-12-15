import type { DescribeContext, PromptKit, SeatNames } from "@ig/core/application";
import type { CoreEvent, EventEnvelope, SeatId } from "@ig/core/domain";
import type { DiscoElysiumEvent } from "./events.ts";
import { describeMove } from "./moves.ts";

type Visible = CoreEvent | DiscoElysiumEvent;

/**
 * How a Disco Elysium stream reads in a contestant's record (ADR 15, ADR 27).
 * There is no `resultLine`: the outside game cannot report how a run ended, so the record ends with why the session stopped.
 */
export function discoElysiumRecordKit(): Pick<PromptKit, "describe" | "resultLine"> {
  return {
    describe: (envelope, self, names, context) => describeEvent(envelope, self, names, context),
  };
}

function describeEvent(
  envelope: EventEnvelope,
  _self: SeatId,
  _names: SeatNames,
  _context?: DescribeContext,
): string | undefined {
  const event = envelope.event as Visible;
  switch (event.type) {
    case "episode_started":
    case "phase_started":
    case "screen_shown":
      return undefined;
    case "run_started":
      return `A new session of Disco Elysium begins at turn ${event.firstTurn}${event.continues ? ", carrying on from the last session" : ""}.`;
    case "note_written":
      return `Turn ${event.turn}. You noted: ${event.text}`;
    case "line_spoken":
      return `You said aloud: "${event.text}"`;
    case "move_made":
      return `Then you ${describeMove(event.move)}.`;
    case "move_dropped":
      return `Your move wasn't made: ${event.why}.`;
    case "host_message":
      return `[The Dark] ${event.text}`;
    case "log_folded":
      return `You folded your log into your own summary: ${event.summary}`;
    case "game_saved":
      return event.error !== undefined ? (event.note ?? `(The game couldn't be saved here: ${event.error}.)`) : undefined;
    case "paused":
      return `Play paused: ${event.reason}.`;
    case "resumed":
      return "Play resumed.";
    case "episode_ended":
      return event.ending.kind === "outcome" ? undefined : `The session ended: ${event.ending.reason}.`;
    default:
      return undefined;
  }
}
