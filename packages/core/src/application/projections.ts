import {
  seatCanSee,
  spectatorCanSee,
  type CoreEvent,
  type EventEnvelope,
  type FloorEvent,
  type SeatId,
  type SeatView,
  type Viewer,
} from "../domain/index.ts";

/** Whether a viewer may see an event during play (ADR 5). */
export function isVisibleTo(envelope: EventEnvelope, viewer: Viewer): boolean {
  return viewer.kind === "seat" ? seatCanSee(envelope.audience, viewer.seat) : spectatorCanSee(envelope.audience);
}

export function project(events: readonly EventEnvelope[], viewer: Viewer): EventEnvelope[] {
  return events.filter((envelope) => isVisibleTo(envelope, viewer));
}

/** SeatView: what one seat may see during play. This is all an agent is ever given. */
export function seatView(events: readonly EventEnvelope[], seat: SeatId): SeatView {
  return { seat, events: project(events, { kind: "seat", seat }) };
}

/** SpectatorView: what the screen shows when the operator spectates. */
export function spectatorView(events: readonly EventEnvelope[]): EventEnvelope[] {
  return project(events, { kind: "spectator" });
}

export interface SeatNames {
  name(seat: SeatId): string;
}

/** Writes a module's own events as a line, or returns undefined to fall back to the core's wording. */
export type EventDescriber = (envelope: EventEnvelope, names: SeatNames) => string | undefined;

/**
 * MatchLog: every event of an episode as readable lines, for the txt log.
 * It includes private reasoning, which is for developers and analysts (ADR 7).
 */
export function matchLog(events: readonly EventEnvelope[], describe: EventDescriber): string[] {
  const names = seatNames(events);
  return events.flatMap((envelope) => {
    const line = matchLogLine(envelope, describe, names);
    return line === undefined ? [] : [line];
  });
}

/** One event as a match log line, for printing an episode live. */
export function matchLogLine(envelope: EventEnvelope, describe: EventDescriber, names: SeatNames): string | undefined {
  const text = describe(envelope, names) ?? describeCoreEvent(envelope, names);
  if (text === undefined) return undefined;
  const isHeading = ["episode_started", "phase_started", "episode_ended"].includes(envelope.event.type);
  return isHeading ? text : `  ${text}`;
}

export function seatNames(events: readonly EventEnvelope[]): SeatNames {
  const started = events.find((e) => e.event.type === "episode_started")?.event as
    | Extract<CoreEvent, { type: "episode_started" }>
    | undefined;
  const byId = new Map(started?.seats.map((s) => [s.seatId, s.displayName]) ?? []);
  return { name: (seat) => byId.get(seat) ?? seat };
}

function describeCoreEvent(envelope: EventEnvelope, names: SeatNames): string | undefined {
  const event = envelope.event as CoreEvent | FloorEvent;
  switch (event.type) {
    case "episode_started":
      return `Episode ${envelope.episodeId}: ${event.moduleId} ${event.rulesetVersion}, seed ${event.seed}, seats ${event.seats.map((s) => s.displayName).join(", ")}`;
    case "phase_started":
      return `\n== Round ${event.round} · ${event.phase}`;
    case "reasoning":
      return `(${names.name(event.seat)} thinks) ${event.text}`;
    case "aside":
      return `(${names.name(event.seat)}, to the audience) ${event.text}`;
    case "bid_placed":
      return `${names.name(event.seat)} bids ${event.bid}: ${event.reason}`;
    case "floor_granted":
      return `Floor to ${names.name(event.seat)} (${event.policy}${event.tieBreak ? ", tie broken by lot" : ""})`;
    case "episode_ended":
      return event.ending.kind === "outcome" ? "Episode ended." : `Episode ${event.ending.kind}: ${event.ending.reason}`;
    default:
      return undefined;
  }
}
