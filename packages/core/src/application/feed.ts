import type { EpisodeId, EventEnvelope, Viewer } from "../domain/index.ts";
import type { EpisodeFeed, FeedMessage } from "../ports/index.ts";
import { isVisibleTo } from "./projections.ts";

interface Subscriber {
  readonly viewer: Viewer;
  readonly send: (message: FeedMessage) => void;
}

/**
 * The live episode as each viewer may see it. The runner publishes every event; each
 * subscriber only ever receives what its projection allows (ADR 5).
 */
export function createEpisodeFeed(): EpisodeFeed & { publish(envelope: EventEnvelope): void } {
  let episodeId: EpisodeId | undefined;
  let log: EventEnvelope[] = [];
  const subscribers = new Set<Subscriber>();

  const deliver = (subscriber: Subscriber, envelope: EventEnvelope) => {
    if (isVisibleTo(envelope, subscriber.viewer)) subscriber.send({ type: "event", envelope });
  };

  return {
    publish(envelope) {
      if (envelope.episodeId !== episodeId) {
        episodeId = envelope.episodeId;
        log = [];
        for (const subscriber of subscribers) subscriber.send({ type: "episode", episodeId });
      }
      log.push(envelope);
      for (const subscriber of subscribers) deliver(subscriber, envelope);
    },
    subscribe(viewer, send) {
      const subscriber = { viewer, send };
      send({ type: "hello", viewer });
      if (episodeId) {
        send({ type: "episode", episodeId });
        for (const envelope of log) deliver(subscriber, envelope);
      }
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
  };
}
