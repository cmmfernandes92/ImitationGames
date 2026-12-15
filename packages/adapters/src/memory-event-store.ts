import type { Ending, EpisodeId, EventEnvelope } from "@ig/core/domain";
import type { EpisodeRecord, EventStore, NewEpisode } from "@ig/core/ports";
import { assertAppendable, assertCanonSettable, withMatchCanon } from "./event-store-rules.ts";

/** An event store in memory, for tests and headless runs that don't need to keep anything. */
export function createMemoryEventStore(): EventStore {
  const episodes = new Map<EpisodeId, EpisodeRecord>();
  const events = new Map<EpisodeId, EventEnvelope[]>();
  /** An episode as readers see it: a linked one with its match's canon flag (ADR 11). */
  const read = (episode: EpisodeRecord | undefined) => (episode?.linkedTo ? withMatchCanon(episode, episodes.get(episode.linkedTo)) : episode);

  return {
    createEpisode(episode: NewEpisode) {
      if (episodes.has(episode.episodeId)) throw new Error(`episode ${episode.episodeId} already exists`);
      const { canon, ...rest } = episode;
      // A linked episode holds no canon flag of its own (ADR 11).
      episodes.set(episode.episodeId, { ...rest, ...(canon && !episode.linkedTo ? { canon } : {}), status: "running" });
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
    setCanon(episodeId, canon) {
      const episode = episodes.get(episodeId);
      if (!episode) throw new Error(`unknown episode ${episodeId}`);
      assertCanonSettable(episode);
      if (episode.canonLockedBy) throw new Error(`episode ${episodeId}: canon is locked by memory session ${episode.canonLockedBy}`);
      episodes.set(episodeId, { ...episode, canon });
    },
    lockCanon(episodeId, sessionId) {
      // Reading a linked episode locks its match, whose flag it follows (ADR 11).
      const target = episodes.get(episodeId)?.linkedTo ?? episodeId;
      const episode = episodes.get(target);
      if (!episode?.canon) return false;
      if (!episode.canonLockedBy) episodes.set(target, { ...episode, canonLockedBy: sessionId });
      return true;
    },
    getEpisode: (episodeId) => read(episodes.get(episodeId)),
    listEpisodes: () => [...episodes.values()].map((e) => read(e)!),
    readEvents: (episodeId) => [...(events.get(episodeId) ?? [])],
  };
}
