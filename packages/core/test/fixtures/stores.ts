import type { EventEnvelope } from "../../src/domain/index.ts";
import type { EpisodeRecord, EventStore, RequestTelemetry, Telemetry } from "../../src/ports/index.ts";

/** A minimal store for core tests; the real adapters have their own contract tests. */
export function arrayStore(): EventStore & { events: EventEnvelope[] } {
  const events: EventEnvelope[] = [];
  let episode: EpisodeRecord | undefined;
  return {
    events,
    createEpisode: (e) => {
      episode = { ...e, status: "running" };
    },
    append: (envelope) => {
      events.push(envelope);
    },
    finishEpisode: (_id, ending, endedAt) => {
      if (episode) episode = { ...episode, status: "ended", ending, endedAt };
    },
    getEpisode: () => episode,
    listEpisodes: () => (episode ? [episode] : []),
    readEvents: () => events,
    setCanon() {},
    lockCanon: () => true,
  };
}

export function recordingTelemetry(): Telemetry & { entries: RequestTelemetry[] } {
  const entries: RequestTelemetry[] = [];
  return { entries, recordRequest: (entry) => entries.push(entry), recordModelCall: () => {} };
}

export const fixedClock = { now: () => "2026-10-26T12:00:00.000Z" };
