import type { Ending, EpisodeId, EventEnvelope } from "@ig/core/domain";
import type { EpisodeRecord, EventStore, NewEpisode } from "@ig/core/ports";
import { assertAppendable } from "./event-store-rules.ts";

/** An event store in memory, for tests and headless runs that don't need to keep anything. */
export function createMemoryEventStore(): EventStore {
  const episodes = new Map<EpisodeId, EpisodeRecord>();
  const events = new Map<EpisodeId, EventEnvelope[]>();

  return {
    createEpisode(episode: NewEpisode) {
      if (episodes.has(episode.episodeId)) throw new Error(`episode ${episode.episodeId} already exists`);
      episodes.set(episode.episodeId, { ...episode, status: "running" });
      events.set(episode.episodeId, []);
    },
    append(envelope) {
      const log = events.get(envelope.episodeId);
      const episode = episodes.get(envelope.episodeId);
      assertAppendable(episode, log?.length ?? 0, envelope);
      // Envelopes are immutable values, so they are kept as given.
      log?.push(envelope);
    },
    finishEpisode(episodeId, ending: Ending, endedAt) {
      const episode = episodes.get(episodeId);
      if (!episode) throw new Error(`unknown episode ${episodeId}`);
      episodes.set(episodeId, { ...episode, status: "ended", ending, endedAt });
    },
    getEpisode: (episodeId) => episodes.get(episodeId),
    listEpisodes: () => [...episodes.values()],
    readEvents: (episodeId) => [...(events.get(episodeId) ?? [])],
  };
}
