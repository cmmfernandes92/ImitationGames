import type { EpisodeId, EventEnvelope, Seat, Viewer } from "../domain/index.ts";
import type { EpisodeFeed, FeedMessage } from "../ports/index.ts";
import { isVisibleTo } from "./projections.ts";

interface Subscriber {
  readonly viewer: Viewer;
  readonly send: (message: FeedMessage) => void;
}

export interface StagedEpisode {
  readonly episodeId: EpisodeId;
  readonly moduleId: string;
  readonly seats: readonly Seat[];
}

/**
 * The live episode as each viewer may see it. The runner publishes every event; each
 * subscriber only ever receives what its projection allows (ADR 5). An episode may be
 * staged ahead of its start so viewers can prepare their 3D places before START.
 */
export function createEpisodeFeed(): EpisodeFeed & {
  publish(envelope: EventEnvelope): void;
  stage(info: StagedEpisode): void;
} {
  let episodeId: EpisodeId | undefined;
  let staged: StagedEpisode | undefined;
  let log: EventEnvelope[] = [];
  const subscribers = new Set<Subscriber>();

  const deliver = (subscriber: Subscriber, envelope: EventEnvelope) => {
    if (isVisibleTo(envelope, subscriber.viewer)) subscriber.send({ type: "event", envelope });
  };

  return {
    stage(info) {
      episodeId = undefined;
      log = [];
      staged = info;
      const message: FeedMessage = { type: "staged", episodeId: info.episodeId, moduleId: info.moduleId, seats: info.seats };
      for (const subscriber of subscribers) subscriber.send(message);
    },
    publish(envelope) {
      if (envelope.episodeId !== episodeId) {
        episodeId = envelope.episodeId;
        staged = undefined;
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
      } else if (staged) {
        send({ type: "staged", episodeId: staged.episodeId, moduleId: staged.moduleId, seats: staged.seats });
      }
      // Everything before this happened before the viewer connected.
      send({ type: "caught_up" });
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
  };
}
